import { getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';

const APP_NAME = 'paulik-reisch-games';
const LEGACY_PROJECT_ID = 'hallo-welt-paulik-reisch';
export const GAMES_EMULATOR_PROJECT_ID = 'demo-paulikreisch-games';
export const GAMES_EMULATOR_HOST = '127.0.0.1';
export const GAMES_AUTH_EMULATOR_PORT = 9098;
export const GAMES_FIRESTORE_EMULATOR_PORT = 8088;

export type GamesFirebase = { auth: Auth; db: Firestore };
type ResolvedConfig = { mode: 'emulator' | 'remote'; options: FirebaseOptions };

type ConfigInput = {
  enabled: boolean;
  emulator: boolean;
  development: boolean;
  hostname: string;
  allowedHost?: string;
  options: FirebaseOptions;
};

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);
const HOST_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]{2,63}$/;
const PROJECT_PATTERN = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;

/** This gate uses only public browser settings, never the main Firebase app or its credentials. */
export function resolveGamesFirebaseConfig(input: ConfigInput): ResolvedConfig | null {
  if (!input.enabled) return null;
  const { options } = input;
  if (input.emulator) {
    // The local demo project never falls back to actual Firebase, even when parts
    // of a remote configuration have accidentally been supplied.
    if (!input.development || !LOOPBACK.has(input.hostname) || Object.values(options).some(Boolean)) return null;
    return {
      mode: 'emulator',
      options: {
        apiKey: 'demo-api-key',
        authDomain: `${GAMES_EMULATOR_PROJECT_ID}.firebaseapp.com`,
        projectId: GAMES_EMULATOR_PROJECT_ID,
        appId: '1:111111111111:web:0000000000000000000000',
        messagingSenderId: '111111111111',
      },
    };
  }

  const allowedHost = input.allowedHost ?? 'games.paulikreisch.de';
  if (!HOST_PATTERN.test(allowedHost) || allowedHost === 'paulikreisch.de' ||
      allowedHost === 'admin.paulikreisch.de' || input.hostname !== allowedHost) return null;

  const { apiKey, authDomain, appId, projectId, messagingSenderId } = options;
  // Use the dedicated project's normal Auth helper for the popup flow. Do not
  // point at an arbitrary third-party auth host or the existing admin database.
  if (!projectId || !PROJECT_PATTERN.test(projectId) || projectId === LEGACY_PROJECT_ID ||
      projectId.startsWith('demo-') || authDomain !== `${projectId}.firebaseapp.com` ||
      !apiKey || !/^AIza[\w-]{25,60}$/.test(apiKey) ||
      !messagingSenderId || !/^\d{6,20}$/.test(messagingSenderId) ||
      !appId || !appId.startsWith(`1:${messagingSenderId}:web:`) || !/^[0-9a-f]{12,64}$/.test(appId.slice(`1:${messagingSenderId}:web:`.length))) return null;
  return { mode: 'remote', options: { apiKey, authDomain, appId, projectId, messagingSenderId } };
}

function getBrowserConfig(): ResolvedConfig | null {
  if (typeof window === 'undefined') return null;
  return resolveGamesFirebaseConfig({
    enabled: process.env.NEXT_PUBLIC_GAMES_FIREBASE_ENABLED === '1',
    emulator: process.env.NEXT_PUBLIC_GAMES_FIREBASE_EMULATOR === '1',
    development: process.env.NODE_ENV === 'development',
    hostname: window.location.hostname,
    allowedHost: process.env.NEXT_PUBLIC_GAMES_FIREBASE_ALLOWED_HOST,
    // These must be static env references for Next.js to inline into the bundle.
    options: {
      apiKey: process.env.NEXT_PUBLIC_GAMES_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_GAMES_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_GAMES_FIREBASE_PROJECT_ID,
      appId: process.env.NEXT_PUBLIC_GAMES_FIREBASE_APP_ID,
      messagingSenderId: process.env.NEXT_PUBLIC_GAMES_FIREBASE_MESSAGING_SENDER_ID,
    },
  });
}

/** Check the staging flag and host without initializing Auth or Firestore. */
export function isGamesFirebaseAvailable(): boolean {
  return getBrowserConfig() !== null;
}

let connected: { mode: ResolvedConfig['mode']; projectId: string; firebase: GamesFirebase } | undefined;

export function getGamesFirebase(): GamesFirebase | null {
  const config = getBrowserConfig();
  const projectId = config?.options.projectId;
  if (!config || !projectId) return null;
  if (connected) {
    return connected.mode === config.mode && connected.projectId === projectId ? connected.firebase : null;
  }
  // An existing app without this module's successfully connected state cannot be
  // assumed to be safe to reuse. Reloading the browser is sufficient after HMR.
  if (getApps().some(app => app.name === APP_NAME)) return null;
  try {
    const app = initializeApp(config.options, APP_NAME);
    const auth = getAuth(app);
    if (config.mode === 'emulator') {
      connectAuthEmulator(auth, `http://${GAMES_EMULATOR_HOST}:${GAMES_AUTH_EMULATOR_PORT}`);
    }
    const db = getFirestore(app);
    if (config.mode === 'emulator') {
      connectFirestoreEmulator(db, GAMES_EMULATOR_HOST, GAMES_FIRESTORE_EMULATOR_PORT);
    }
    const firebase = { auth, db };
    connected = { mode: config.mode, projectId, firebase };
    return firebase;
  } catch {
    // A partial initialization must not become a working connection later in this
    // page. The named-app check above keeps this unavailable until reload.
    return null;
  }
}
