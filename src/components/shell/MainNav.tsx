import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Section } from "../../lib/navigation";

type Box = { x: number; y: number; width: number; height: number };

// Barra "Seções principais" com indicador deslizante sob a seção ativa (produção 25/10).
export default function MainNav({ items, active, onSelect }: { items: [Section, string][]; active: Section; onSelect: (s: Section) => void }) {
  const ref = useRef<HTMLElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const signature = items.map((i) => i[0]).join("|");
  useLayoutEffect(() => {
    let alive = true;
    const measure = () => {
      const current = ref.current?.querySelector<HTMLElement>('[aria-current="page"]');
      if (current && current.offsetWidth > 0) setBox({ x: current.offsetLeft, y: current.offsetTop, width: current.offsetWidth, height: current.offsetHeight });
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ref.current) observer?.observe(ref.current);
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(() => { if (alive) measure(); });
    return () => {
      alive = false;
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [active, signature]);
  return (
    <nav ref={ref} className={`v-main-nav ${box ? "v-nav-measured" : ""}`} aria-label="Seções principais" style={{ "--v-nav-count": items.length } as CSSProperties}>
      {box && <span className="v-nav-indicator" aria-hidden="true" style={{ width: box.width, height: box.height, transform: `translate(${box.x}px,${box.y}px)` }} />}
      {items.map(([id, label]) => (
        <button key={id} aria-current={active === id ? "page" : undefined} onClick={() => onSelect(id)}>{label}</button>
      ))}
    </nav>
  );
}
