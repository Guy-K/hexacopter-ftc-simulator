import { useEffect, useRef } from "react";
import { HEALTH_COLORS } from "./healthColors";
import { geometricSignature } from "../../sim/math";
import type { Telemetry } from "../../sim/types";

interface ResidualChartProps {
  telemetry: Telemetry;
}

/**
 * Draws the geometric test of article §3.2.
 * The six rays are the arm signatures τ_i of eq. (12), projected onto
 * the roll-pitch plane. The white arrow is the residual r of eq. (10).
 * Each ray has the health colour of its rotor, and the isolated one is thicker.
 * A rotor fault holds r on one ray; unstructured wind, §2.3, makes it wander.
 * The label E∥ is the projected residual norm of eq. (11).
 */
export function ResidualChart({ telemetry }: ResidualChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trailRef = useRef<Array<{ x: number; y: number }>>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = width * 0.5;
    const cy = height * 0.52;
    const radius = Math.min(width, height) * 0.36;
    const scale = radius / 0.85;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0a1222";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "#1d2d4d";
    ctx.lineWidth = 1;
    for (let ring = 1; ring <= 3; ring += 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, (radius * ring) / 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - radius - 8, cy);
    ctx.lineTo(cx + radius + 8, cy);
    ctx.moveTo(cx, cy - radius - 8);
    ctx.lineTo(cx, cy + radius + 8);
    ctx.stroke();

    ctx.fillStyle = "#8aa0c8";
    ctx.font = '11px "IBM Plex Mono", monospace';
    ctx.fillText("roll τx", cx + radius - 18, cy - 8);
    ctx.fillText("pitch τy", cx + 8, cy - radius + 4);

    for (let i = 0; i < 6; i += 1) {
      const signature = geometricSignature(i);
      const color = HEALTH_COLORS[telemetry.rotorHealth[i]!];
      const nx = signature.x;
      const ny = -signature.y;
      ctx.strokeStyle = color;
      ctx.globalAlpha = telemetry.isolatedRotor === i ? 1 : 0.6;
      ctx.lineWidth = telemetry.isolatedRotor === i ? 4 : 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + nx * radius, cy + ny * radius);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.font = '600 12px "IBM Plex Sans", sans-serif';
      ctx.fillText(`M${i + 1}`, cx + nx * (radius + 14) - 8, cy + ny * (radius + 14) + 4);
    }

    // In a crash the residual is far off the scale. Keep the arrow, and its head, in the picture.
    const reach = Math.hypot(telemetry.residual.roll, telemetry.residual.pitch) * scale;
    const fit = Math.min(1, (radius * 1.2) / Math.max(reach, 1e-6));
    const rx = telemetry.residual.roll * scale * fit;
    const ry = -telemetry.residual.pitch * scale * fit;
    trailRef.current.push({ x: rx, y: ry });
    if (trailRef.current.length > 48) trailRef.current.shift();

    trailRef.current.forEach((point, index) => {
      const alpha = (index + 1) / trailRef.current.length;
      ctx.fillStyle = `rgba(255,255,255,${0.08 + alpha * 0.25})`;
      ctx.beginPath();
      ctx.arc(cx + point.x, cy + point.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });

    const mag = Math.hypot(rx, ry);
    ctx.strokeStyle = "#f8fafc";
    ctx.fillStyle = "#f8fafc";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + rx, cy + ry);
    ctx.stroke();
    if (mag > 4) {
      const angle = Math.atan2(ry, rx);
      ctx.beginPath();
      ctx.moveTo(cx + rx, cy + ry);
      ctx.lineTo(cx + rx - 10 * Math.cos(angle - 0.4), cy + ry - 10 * Math.sin(angle - 0.4));
      ctx.lineTo(cx + rx - 10 * Math.cos(angle + 0.4), cy + ry - 10 * Math.sin(angle + 0.4));
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = "#9fb0d0";
    ctx.font = '11px "IBM Plex Mono", monospace';
    ctx.fillText(`‖r‖ = ${telemetry.residualNorm.toFixed(3)} N·m`, 12, 18);
    ctx.fillText(`E∥ = ${telemetry.residualParallel.toFixed(3)}`, 12, 34);
  }, [telemetry]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 h-full w-full rounded-xl bg-[#0a1222]"
      aria-label="Directional residual vector chart"
    />
  );
}
