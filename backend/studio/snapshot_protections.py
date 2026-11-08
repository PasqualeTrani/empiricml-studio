"""Compute retained snapshot closure from durable references and live leases."""

from datetime import datetime, timezone

from studio.db import Record
from studio.records import records
from studio.snapshot_roots import persistent_roots, retained_job


class ProtectionIndex:
    def __init__(self, db, excluded):
        self.db = db
        self.excluded = excluded
        self.versions = {r.id: r for r in records(db, 'dataset')}
        self.reasons = {}

    def ancestors(self, identifier):
        version = self.versions.get(identifier)
        if version is None:
            return []
        provenance = version.data.get('provenance') or {}
        result = list(provenance.get('inputVersions', {}).values())
        model_id = provenance.get('modelId')
        if model_id:
            model = self.db.get(Record, model_id)
            if model:
                result.extend(model.data.get('inputVersions', {}).values())
        return result

    def protect(self, identifier, reason):
        pending = [identifier]
        visited = set()
        while pending:
            current = pending.pop()
            if not current or current in visited:
                continue
            visited.add(current)
            self.reasons.setdefault(current, set()).add(reason)
            pending.extend(self.ancestors(current))

    def persistent(self):
        for identifier, reason in persistent_roots(self.db, self.excluded):
            self.protect(identifier, reason)

    def execution(self, record):
        data = record.data
        reason = record.kind + ': ' + record.id
        for version in data.get('inputVersions', {}).values():
            self.protect(version, reason)
        for node in data.get('nodes', {}).values():
            self.protect(node.get('versionId'), reason)
            if node.get('jobId'):
                job = self.db.get(Record, node['jobId'])
                if job:
                    self.execution(job)
        if data.get('result') and (
            record.kind == 'deployment-inference' or data.get('cycleId')
        ):
            self.protect(data['result'].get('id'), reason)

    def executions(self):
        kinds = [
            'model-version',
            'execution-cycle',
            'etl-run',
            'etl-preview',
            'deployment-training',
            'deployment-inference',
        ]
        for kind in kinds:
            for record in records(self.db, kind):
                if record.id not in self.excluded and retained_job(record):
                    self.execution(record)

    def leases(self, clock):
        for item in records(self.db, 'snapshot-lease'):
            if datetime.fromisoformat(item.data['expiresAt']) > clock:
                for version in item.data['versions']:
                    self.protect(version, 'Open session: ' + item.id)


def protections(db, clock=None, excluded=None):
    index = ProtectionIndex(db, excluded or set())
    index.persistent()
    index.executions()
    index.leases(clock or datetime.now(timezone.utc))
    return {key: sorted(value) for key, value in index.reasons.items()}
