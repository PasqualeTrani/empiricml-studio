import { useEffect, useState } from 'react';
import { api, post } from '../api';

class SnapshotSession {
  private alive = true;
  private expired = false;
  private leaseId?: string;
  constructor(
    private versions: string[],
    private onError: (message: string) => void,
  ) {}
  private release(id: string) {
    void api(`/snapshot-leases/${id}`, { method: 'DELETE' }).catch(() => {});
  }
  async renew() {
    if (this.expired || this.versions.length === 0) return;
    try {
      const lease = await post<{ id: string }>('/snapshot-leases', {
        versions: this.versions,
        leaseId: this.leaseId,
      });
      this.leaseId = lease.id;
      if (this.alive) this.onError('');
      else this.release(lease.id);
    } catch (failure) {
      if (this.alive) {
        this.expired = true;
        this.onError(
          `Protezione snapshot non disponibile. Aggiorna esplicitamente la sessione. ${String(failure)}`,
        );
      }
    }
  }
  close() {
    this.alive = false;
    if (this.leaseId) this.release(this.leaseId);
  }
}

export function useSnapshotLease(versions: string[], refreshKey = 0) {
  const signature = JSON.stringify([...new Set(versions)].sort());
  const [error, setError] = useState('');
  useEffect(() => {
    const session = new SnapshotSession(JSON.parse(signature), setError);
    void session.renew();
    const timer = setInterval(() => void session.renew(), 60000);
    return () => {
      clearInterval(timer);
      session.close();
    };
  }, [signature, refreshKey]);
  return error;
}
