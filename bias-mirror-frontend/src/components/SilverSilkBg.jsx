import { useEffect, useRef } from "react";

const VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG = `
precision highp float;
uniform float uTime;
uniform vec2 uResolution;
uniform vec3 uColor;
uniform float uSpeed;
uniform float uScale;
uniform float uTwist;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution.xy) / min(uResolution.x, uResolution.y);
  p *= uScale * 1.75;

  float t = uTime * uSpeed * 0.28;

  float angle = uTwist * 0.85 * sin(length(p) * 1.35 - t);
  float c = cos(angle), s = sin(angle);
  p = mat2(c, -s, s, c) * p;

  for (int i = 0; i < 4; i++) {
    float fi = float(i) + 1.0;
    p.x += 0.34 / fi * sin(fi * 2.15 * p.y + t + fi * 1.3);
    p.y += 0.34 / fi * cos(fi * 1.95 * p.x - t * 0.85 + fi * 0.9);
  }

  float fold = 0.5 + 0.5 * sin(p.x * 2.3 + p.y * 1.7);
  float sheen = pow(fold, 2.6) * 0.92 + 0.08 * smoothstep(0.15, 0.85, fold);
  float grain = (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) * 0.018;

  vec3 baseDark = vec3(0.032, 0.024, 0.022);
  vec3 col = mix(baseDark, uColor, sheen * 0.78) + grain;
  gl_FragColor = vec4(col, 1.0);
}
`;

function hexToRgbNorm(hex) {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

export default function SilverSilkBg({
  color = "#ff8a5c",
  speed = 1.0,
  scale = 1.0,
  twist = 1.0,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { alpha: false, antialias: true });
    if (!gl) return;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };

    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, "uTime");
    const uRes = gl.getUniformLocation(prog, "uResolution");
    const uCol = gl.getUniformLocation(prog, "uColor");
    const uSpd = gl.getUniformLocation(prog, "uSpeed");
    const uScl = gl.getUniformLocation(prog, "uScale");
    const uTws = gl.getUniformLocation(prog, "uTwist");

    const rgb = hexToRgbNorm(color);
    let rafId;
    const start = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(canvas.clientWidth * dpr);
      canvas.height = Math.floor(canvas.clientHeight * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    window.addEventListener("resize", resize);

    const loop = (now) => {
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform3f(uCol, rgb[0], rgb[1], rgb[2]);
      gl.uniform1f(uSpd, speed);
      gl.uniform1f(uScl, scale);
      gl.uniform1f(uTws, twist);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [color, speed, scale, twist]);

  return (
    <div className="silk-bg-mask" aria-hidden="true">
      <canvas ref={canvasRef} className="silk-bg-canvas" />
    </div>
  );
}