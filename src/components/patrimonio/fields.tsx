// Campos e métricas compartilhados pelas telas do Patrimônio.

type NumberFieldProps = {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  optional?: boolean;
  allowNegative?: boolean;
};

/** Campo numérico: vazio vira undefined quando opcional (como na produção); senão, NaN e a validação recusa. */
export function NumberField({ label, value, onChange, optional = false, allowNegative = false }: NumberFieldProps) {
  return (
    <label>
      {label}
      <input
        type="number"
        step="any"
        min={allowNegative ? undefined : 0}
        inputMode="decimal"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" && optional ? undefined : e.target.valueAsNumber)}
      />
    </label>
  );
}

export function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="investment-metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
