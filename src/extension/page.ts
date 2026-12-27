// Runs in the page's own environment (world: MAIN): only reads video facts and calls the player API.
import { platformOf } from '../platforms';
import { serveBridge } from '../platforms/bridge';
import { createPageAccess } from '../platforms/page-access';

const platform = platformOf(location.hostname);
if (platform) serveBridge(createPageAccess(platform, window));
