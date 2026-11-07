import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

type CodeResult = {
  code?: string;
  error: { message: string; line: number; column: number } | null;
};
function codeError(result: CodeResult) {
  return result.error
    ? `Riga ${result.error.line}, colonna ${result.error.column}: ${result.error.message}`
    : '';
}
export function useCodeValidation(
  signature: string,
  onValidated: (code: string | null) => void,
) {
  const current = useRef(signature);
  current.current = signature;
  const [error, setError] = useState('');
  const valid = useRef(onValidated);
  valid.current = onValidated;
  useEffect(() => {
    valid.current(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void api<CodeResult>('/etl-code/validate', {
        method: 'POST',
        body: signature,
        signal: controller.signal,
      })
        .then((result) => {
          if (controller.signal.aborted || current.current !== signature)
            return;
          setError(codeError(result));
          valid.current(result.error ? null : JSON.parse(signature).code);
        })
        .catch((cause) => {
          if (!controller.signal.aborted) setError(String(cause));
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [signature]);
  return error;
}
export function useCodeFormatting(
  signature: string,
  apply: (code: string) => void,
) {
  const current = useRef(signature);
  current.current = signature;
  const [failure, setFailure] = useState({ signature: '', message: '' });
  const [formatting, setFormatting] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function format() {
    setFormatting(true);
    try {
      const result = await api<CodeResult>('/etl-code/format', {
        method: 'POST',
        body: signature,
      });
      if (!mounted.current || current.current !== signature) return;
      setFailure({ signature, message: codeError(result) });
      if (result.code !== undefined) apply(result.code);
    } catch (cause) {
      if (mounted.current && current.current === signature)
        setFailure({ signature, message: String(cause) });
    } finally {
      if (mounted.current) setFormatting(false);
    }
  }
  const error = failure.signature === signature ? failure.message : '';
  return { error, formatting, format };
}
