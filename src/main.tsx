import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppController } from './app/controller';
import { createPlatform } from './platform';
import { createAppStore } from './state/appStore';
import { App } from './ui/App';
import { AppContext } from './ui/context';
import './styles.css';

async function boot() {
  const store = createAppStore();
  const root = createRoot(document.getElementById('root') as HTMLElement);
  try {
    const controller = await AppController.create(createPlatform(), store);
    window.addEventListener('beforeunload', () => void controller.idle());
    root.render(
      <StrictMode>
        <AppContext.Provider value={{ controller, store }}>
          <App />
        </AppContext.Provider>
      </StrictMode>,
    );
  } catch (e) {
    root.render(
      <div style={{ padding: 40, fontFamily: 'system-ui' }}>
        <h1>FocusFlow could not start</h1>
        <p>{e instanceof Error ? e.message : String(e)}</p>
      </div>,
    );
  }
}

void boot();
