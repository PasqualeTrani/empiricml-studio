const transforms = [
  ['', 'Nessuna', 'Qualsiasi valore reale finito'],
  ['Log1pTarget', 'Log1p', 'y > -1'],
  ['SquareTarget', 'Quadrato', 'y ≥ 0'],
  ['SqrtTarget', 'Radice quadrata', 'y ≥ 0'],
  ['CubeTarget', 'Cubo', 'Qualsiasi valore reale finito'],
  ['ReciprocalTarget', 'Reciproco', 'y ≠ 0'],
];
export function TargetTransformControl({
  value,
  onChange,
}: {
  value?: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <div>
      <label>
        Trasformazione del target
        <select
          value={value || ''}
          onChange={(event) => onChange(event.target.value || null)}
        >
          {transforms.map(([name, label]) => (
            <option key={name} value={name}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <p>
        Dominio: {transforms.find(([name]) => name === (value || ''))?.[2]}.
        Metriche e previsioni restano nella scala originale. Con early stopping
        la metrica interna usa la scala trasformata.
      </p>
    </div>
  );
}
