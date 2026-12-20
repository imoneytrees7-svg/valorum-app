// Tela de abertura da produção 25/10 (com "Tentar novamente" quando o cofre local não abre).
export default function AppLoader({ label = "Abrindo seu espaço financeiro…", error = false }: { label?: string; error?: boolean }) {
  return (
    <div className="v-loader" role="status">
      <img src="/brand/symbol.svg" alt="Símbolo Valorum" width="1344" height="888" />
      <strong>VALORUM</strong>
      <small>GESTÃO FINANCEIRA E PATRIMONIAL</small>
      <span className="v-loader-bar" />
      <p>{label}</p>
      {error && <button className="v-pill" onClick={() => location.reload()}>Tentar novamente</button>}
    </div>
  );
}
