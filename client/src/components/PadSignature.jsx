import { useEffect, useRef, useState } from "react";

// Cadre de signature manuscrite (souris ou doigt), via Pointer Events —
// voir contratsSignature.js côté serveur (pngDepuisDataUrl attend un PNG
// base64 de moins de 600 000 caractères, ce que ce petit cadre respecte
// largement). Fond toujours blanc (y compris en thème sombre) pour rester
// lisible une fois collé dans le PDF du contrat.
export default function PadSignature({ onChange, hauteur = 160 }) {
  const canvasRef = useRef(null);
  const enCoursRef = useRef(false);
  const dernierPointRef = useRef(null);
  const [vide, setVide] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ratio = window.devicePixelRatio || 1;
    const { width } = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, width) * ratio;
    canvas.height = hauteur * ratio;
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, hauteur);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1e293b";
  }, [hauteur]);

  function position(ev) {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  function debuter(ev) {
    ev.preventDefault();
    enCoursRef.current = true;
    dernierPointRef.current = position(ev);
    canvasRef.current.setPointerCapture?.(ev.pointerId);
  }

  function tracer(ev) {
    if (!enCoursRef.current) return;
    ev.preventDefault();
    const ctx = canvasRef.current.getContext("2d");
    const p = position(ev);
    ctx.beginPath();
    ctx.moveTo(dernierPointRef.current.x, dernierPointRef.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    dernierPointRef.current = p;
    if (vide) setVide(false);
  }

  function terminer() {
    if (!enCoursRef.current) return;
    enCoursRef.current = false;
    onChange?.(canvasRef.current.toDataURL("image/png"));
  }

  function effacer() {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const ratio = window.devicePixelRatio || 1;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width / ratio, canvas.height / ratio);
    setVide(true);
    onChange?.(null);
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: hauteur, touchAction: "none" }}
        className="rounded-xl border border-slate-900/15 cursor-crosshair"
        onPointerDown={debuter}
        onPointerMove={tracer}
        onPointerUp={terminer}
        onPointerLeave={terminer}
        onPointerCancel={terminer}
      />
      <div className="flex justify-between items-center mt-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">Signez avec le doigt ou la souris dans le cadre ci-dessus.</p>
        <button
          type="button"
          onClick={effacer}
          disabled={vide}
          className="text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-40"
        >
          Effacer
        </button>
      </div>
    </div>
  );
}
