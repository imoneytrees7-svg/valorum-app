import { useBizModo } from "../../lib/bizModo";

// Botão para alternar a aba Empresarial entre o modo simples e o avançado (mesmo estilo dos seletores do painel).
export default function BizModoToggle() {
  const [modo, setModo] = useBizModo();
  return (
    <div role="group" aria-label="Modo da aba Empresarial" className="v-segment">
      <button type="button" aria-pressed={modo === "simples"} onClick={() => setModo("simples")}>Modo simples</button>
      <button type="button" aria-pressed={modo === "avancado"} onClick={() => setModo("avancado")}>Modo avançado</button>
    </div>
  );
}
