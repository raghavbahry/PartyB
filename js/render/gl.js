// A thin WebGL2 layer: typed uniforms by name, HDR targets, async shader builds.

export const VS_FULL = `#version 300 es
precision highp float;
out vec2 vUV;
void main(){
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  vUV = p * .5 + .5;
  gl_Position = vec4(p, 0., 1.);
}`;

export class GPU {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false, desynchronized: false,
    });
    if (!gl) throw new Error('no-webgl2');
    this.gl = gl;
    this.setup();
  }

  setup() {
    const gl = this.gl;
    this.f32 = !!gl.getExtension('EXT_color_buffer_float');
    this.f16 = this.f32 || !!gl.getExtension('EXT_color_buffer_half_float');
    this.f32linear = !!gl.getExtension('OES_texture_float_linear');
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'GPU';
    gl.disable(gl.DITHER);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.programs = new Set();
    this.black = this.texture(1, 1, { data: new Uint8Array([0, 0, 0, 255]), format: 'rgba8' });
  }

  /** Starts compiling straight away; `ready()` is cheap to poll. */
  program(fs, vs = VS_FULL, label = '') {
    const gl = this.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs);
    const prog = gl.createProgram();
    gl.attachShader(prog, v); gl.attachShader(prog, f);
    gl.linkProgram(prog);
    const self = this;
    const P = {
      prog, label, uniforms: null, failed: false,
      ready() {
        if (P.uniforms || P.failed) return !P.failed;
        if (self.parallel && !gl.getProgramParameter(prog, self.parallel.COMPLETION_STATUS_KHR)) return false;
        return P.finish();
      },
      finish() {
        if (P.uniforms) return true;
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          if (gl.isContextLost()) return false;
          P.failed = true;
          const log = [gl.getShaderInfoLog(v), gl.getShaderInfoLog(f), gl.getProgramInfoLog(prog)].filter(Boolean).join('\n');
          console.error(`Shader "${label}" failed\n${log}`);
          P.log = log;
          return false;
        }
        P.uniforms = new Map();
        const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
        let unit = 0;
        for (let i = 0; i < n; i++) {
          const a = gl.getActiveUniform(prog, i);
          const name = a.name.replace(/\[0\]$/, '');
          const e = { loc: gl.getUniformLocation(prog, a.name), type: a.type, size: a.size };
          if (a.type === gl.SAMPLER_2D) e.unit = unit++;
          P.uniforms.set(name, e);
        }
        gl.deleteShader(v); gl.deleteShader(f);
        return true;
      },
      use(values) {
        P.finish();
        gl.useProgram(prog);
        // A sampler left over from an earlier pass could point at the texture being
        // written now, which WebGL rejects. Anything unspecified reads black.
        for (const [k, u] of P.uniforms || []) if (u.unit !== undefined && !(values && k in values)) P.set({ [k]: null });
        if (values) P.set(values);
        return P;
      },
      set(values) {
        for (const k in values) {
          const u = P.uniforms?.get(k);
          if (!u) continue;
          const x = values[k];
          switch (u.type) {
            case gl.FLOAT: x.length === undefined ? gl.uniform1f(u.loc, x) : gl.uniform1fv(u.loc, x); break;
            case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, x); break;
            case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, x); break;
            case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, x); break;
            case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, x); break;
            case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.loc, false, x); break;
            case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, x); break;
            case gl.SAMPLER_2D:
              gl.activeTexture(gl.TEXTURE0 + u.unit);
              gl.bindTexture(gl.TEXTURE_2D, (x && (x.tex || x)) || self.black.tex);
              gl.uniform1i(u.loc, u.unit);
              break;
            default: break;
          }
        }
        return P;
      },
    };
    this.programs.add(P);
    return P;
  }

  texture(w, h, { format = 'rgba16f', filter = 'linear', wrap = 'clamp', data = null } = {}) {
    const gl = this.gl;
    const F = {
      rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT],
      rg16f: [gl.RG16F, gl.RG, gl.HALF_FLOAT], r16f: [gl.R16F, gl.RED, gl.HALF_FLOAT],
      r8: [gl.R8, gl.RED, gl.UNSIGNED_BYTE], rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
    }[format];
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, F[0], w, h, 0, F[1], F[2], data);
    const fl = filter === 'linear' && (format !== 'rgba32f' || this.f32linear) ? gl.LINEAR : gl.NEAREST;
    const wr = wrap === 'repeat' ? gl.REPEAT : wrap === 'mirror' ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fl);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fl);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr);
    return { tex, w, h, format, F };
  }

  target(w, h, opts = {}) {
    const gl = this.gl;
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const t = this.texture(w, h, opts);
    t.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    if (opts.depth) {
      t.rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, t.rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.rb);
    }
    t.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return t;
  }

  /** Two targets of which one is read while the other is written. */
  pingpong(w, h, opts) {
    const a = this.target(w, h, opts), b = this.target(w, h, opts);
    const pp = { read: a, write: b, w: a.w, h: a.h, swap() { const t = pp.read; pp.read = pp.write; pp.write = t; }, free: () => { this.free(a); this.free(b); } };
    return pp;
  }

  free(t) {
    if (!t) return;
    if (t.free) return t.free();
    const gl = this.gl;
    if (t.fbo) gl.deleteFramebuffer(t.fbo);
    if (t.rb) gl.deleteRenderbuffer(t.rb);
    gl.deleteTexture(t.tex);
  }

  bind(target, clear) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height);
    if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | (target?.rb ? gl.DEPTH_BUFFER_BIT : 0)); }
  }

  quad() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  blend(mode) {
    const gl = this.gl;
    if (!mode) return gl.disable(gl.BLEND);
    gl.enable(gl.BLEND);
    if (mode === 'add') gl.blendFunc(gl.ONE, gl.ONE);
    else if (mode === 'alpha') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
}
