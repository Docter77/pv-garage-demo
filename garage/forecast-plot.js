// Both sizes use the same 193 samples and the same vertical scale.
class ForecastPlot extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({mode:'open'});
    root.innerHTML = `<style>
      :host{display:block;position:relative;margin:10px 6px 6px 33px;height:45px;color:#b1ccda;font:10px Arial}
      :host([hidden]){display:none}
      :host([compact]){height:36px;margin-top:16px}
      svg{display:block;width:100%;height:100%;overflow:visible}
      path{vector-effect:non-scaling-stroke}
      span{position:absolute;right:calc(100% + 5px);transform:translateY(-50%);white-space:nowrap}
      .mid{top:50%}.zero{top:100%}
      :host([compact]) .mid{display:none}
      i{position:absolute;transform:translate(-50%,-50%);border-radius:50%;width:6px;height:6px;background:#fff0aa}
    </style>
    <span class="max"></span><span class="mid"></span><span class="zero">0</span>
    <svg viewBox="0 0 192 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="gold" x2="0" y2="1"><stop stop-color="#ffbf51" stop-opacity=".48"/><stop offset="1" stop-color="#ff9935" stop-opacity=".035"/></linearGradient></defs>
      <path d="M0 2H192 M0 50H192 M0 98H192 M0 2V98 M48 2V98 M96 2V98 M144 2V98 M192 2V98" fill="none" stroke="#96cde236"/>
      <g><path class="area" fill="url(#gold)"/><path class="line" fill="none" stroke="#ffc658" stroke-width="1.8"/></g>
      <path class="cursor" stroke="#60e9ff"/>
    </svg><i></i>`;
  }

  update(t, enabled) {
    this.hidden = !enabled;
    if (!enabled) return;
    const find = sel => this.shadowRoot.querySelector(sel);
    if (this.line !== t.line || this.scale !== t.scale) {
      this.line = t.line;
      this.scale = t.scale;
      find('.max').textContent = t.scale / 1000 + ' kW';
      find('.mid').textContent = t.scale / 2000;
      find('.line').setAttribute('d', t.line);
      find('.area').setAttribute('d', t.area);
    }
    find('g').style.opacity = t.night ? '.46' : '1';
    find('.cursor').setAttribute('d', 'M' + t.step + ' 0V100');
    const dot = find('i');
    dot.style.left = t.step / 192 * 100 + '%';
    dot.style.top = t.marker + '%';
    this.setAttribute('aria-label', 'Simulated PV: ' + t.value + ', peak ' + t.peak);
  }
}
customElements.define('garage-forecast-plot', ForecastPlot);
