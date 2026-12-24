import './styles/main.css';
import { VeloraApp } from './ui/app';

declare global {
  interface Window {
    __VELORA__?: VeloraApp;
  }
}

const root = document.getElementById('app');
if (root) {
  const app = new VeloraApp(root);
  window.__VELORA__ = app;
  void app.bootEngine();
}
