import { options, render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import './styles/base.css';
import './styles/today.css';
import './styles/views.css';

// Preact 11 no longer appends "px" to numeric inline styles. Restore the
// Preact 10 behaviour (same list of unitless properties) for the whole app.
const UNITLESS = /acit|ex(?:s|g|n|p|$)|rph|grid|ows|mnc|ntw|ine[ch]|zoo|^ord|itera/i;
const prevVnode = options.vnode;
options.vnode = (vnode) => {
  const style = (vnode.props as any)?.style;
  if (typeof vnode.type === 'string' && style && typeof style === 'object') {
    for (const k in style) {
      const v = style[k];
      if (typeof v === 'number' && v !== 0 && k[0] !== '-' && !UNITLESS.test(k)) style[k] = v + 'px';
    }
  }
  prevVnode?.(vnode);
};

registerSW({ immediate: true });

render(<App />, document.getElementById('app')!);
