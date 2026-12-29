import { SpeedEngine } from '../core/engine';
import { Store } from '../core/store';
import { tabMemory, watchPage } from '../core/watch';
import { createAdapter, platformOf } from '../platforms';
import { bridgeClient } from '../platforms/bridge';
import { mountInPageControl } from '../ui/in-page';
import { chromeBackend } from './backend';
import { type Command, OPEN_MANAGER, PORT } from './messages';

async function main(): Promise<void> {
  const platform = platformOf(location.hostname);
  if (!platform) return;
  const store = new Store(chromeBackend);
  await store.init();
  const adapter = createAdapter(platform, bridgeClient);
  const engine = new SpeedEngine(adapter, store, Date.now, tabMemory);

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== PORT) return;
    const send = () => port.postMessage(engine.state);
    const unsubscribe = engine.subscribe(send);
    port.onDisconnect.addListener(unsubscribe);
    port.onMessage.addListener((command: Command) => {
      if (command.type === 'setSpeed') void engine.setSpeed(command.rate, command.done, command.creatorId);
      else if (command.type === 'setPlatformDefault') void engine.setPlatformDefault();
      else if (command.type === 'setAutoRemember') void engine.setAutoRemember(command.on, command.creatorId);
      else if (command.type === 'forget') void engine.forget(command.creatorId);
    });
    send();
  });

  watchPage(engine);
  mountInPageControl({
    adapter, engine, store,
    openManager: () => void chrome.runtime.sendMessage(OPEN_MANAGER),
  });
}

void main();
