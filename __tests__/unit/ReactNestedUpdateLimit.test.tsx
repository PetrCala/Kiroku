/**
 * Guards the `react-native` patch that stops React throwing "Maximum update
 * depth exceeded" at updates that don't loop (see patches/details.md).
 *
 * It drives the Fabric renderers the app ships, not react-test-renderer, with a
 * stand-in for the native UI manager. Nothing here renders a host view.
 */
import type ReactDefault from 'react';
import type {ReactElement} from 'react';

type Renderer = {
  render: (
    element: ReactElement,
    containerTag: number,
    callback: null,
    concurrentRoot: boolean,
    options: {onUncaughtError: (error: Error) => void},
  ) => unknown;
  stopSurface: (containerTag: number) => void;
};

type Store = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => boolean;
  load: () => void;
};

const testGlobal = global as unknown as Record<string, unknown>;

// Both have to exist before a renderer is required.
/* eslint-disable @typescript-eslint/naming-convention -- native names */
testGlobal.nativeFabricUIManager = {
  createChildSet: () => [],
  appendChildToSet: () => {},
  completeRoot: () => {},
  registerEventHandler: () => {},
  unstable_DiscreteEventPriority: 1,
  unstable_DefaultEventPriority: 16,
  unstable_getCurrentEventPriority: () => 16,
};
/* eslint-enable @typescript-eslint/naming-convention */
// As on a device: urgent renders flush in a microtask.
testGlobal.RN$enableMicrotasksInReact = true;

/** Lets microtasks run, but not the tasks React renders default updates in. */
async function flushMicrotasks() {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

/** Lets React finish everything it has scheduled. */
function idle() {
  return new Promise(resolve => {
    setTimeout(resolve, 50);
  });
}

function createStore(): Store {
  let loaded = false;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => loaded,
    load() {
      loaded = true;
      listeners.forEach(listener => listener());
    },
  };
}

describe.each([
  [
    'ReactFabric-prod',
    () =>
      require('react-native/Libraries/Renderer/implementations/ReactFabric-prod') as Renderer,
  ],
  [
    'ReactFabric-dev',
    () =>
      require('react-native/Libraries/Renderer/implementations/ReactFabric-dev') as Renderer,
  ],
])('nested update limit in %s', (_name, loadRenderer) => {
  let React: typeof ReactDefault;
  let renderer: Renderer;
  let errors: string[];

  beforeEach(() => {
    jest.useRealTimers();
    jest.resetModules();
    React = require('react') as typeof ReactDefault;
    renderer = loadRenderer();
    errors = [];
  });

  afterEach(async () => {
    renderer.stopSurface(1);
    await idle();
  });

  function render(element: ReactElement) {
    renderer.render(element, 1, null, true, {
      onUncaughtError: error => errors.push(error.message),
    });
    return idle();
  }

  it('does not throw at unrelated updates while an update stays pending', async () => {
    function Placeholder() {
      const [isVisible, setIsVisible] = React.useState(true);
      React.useEffect(() => {
        // Changes nothing, but stays queued. A later urgent render skips it,
        // which leaves it pending on the root.
        setIsVisible(true);
      }, []);
      return isVisible ? null : null;
    }

    function Content({
      store,
      onLoad,
    }: {
      store: Store;
      onLoad: (loadCount: number) => void;
    }) {
      const isLoaded = React.useSyncExternalStore(
        store.subscribe,
        store.getSnapshot,
      );
      React.useLayoutEffect(() => {
        if (!isLoaded) {
          return;
        }
        onLoad(1);
      }, [isLoaded, onLoad]);
      return null;
    }

    function Row({store}: {store: Store}) {
      const [, setLoadCount] = React.useState(0);
      return (
        <>
          <Content store={store} onLoad={setLoadCount} />
          <Placeholder />
        </>
      );
    }

    // Two commits per store, so 40 stores go well past the limit of 50.
    const stores = Array.from({length: 40}, createStore);
    await render(
      <>
        {stores.map((store, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <Row key={index} store={store} />
        ))}
      </>,
    );

    for (const store of stores) {
      try {
        store.load();
      } catch (error) {
        errors.push((error as Error).message);
      }
      // eslint-disable-next-line no-await-in-loop
      await flushMicrotasks();
    }
    await idle();

    expect(errors).toEqual([]);
  });

  it('still stops a layout effect that updates forever', async () => {
    function Loop() {
      const [count, setCount] = React.useState(0);
      React.useLayoutEffect(() => {
        setCount(count + 1);
      }, [count]);
      return null;
    }

    await render(<Loop />);

    expect(errors).toEqual([
      expect.stringContaining('Maximum update depth exceeded'),
    ]);
  });

  it('still stops a loop that an outside update starts', async () => {
    const store = createStore();

    function Loop() {
      const isLoaded = React.useSyncExternalStore(
        store.subscribe,
        store.getSnapshot,
      );
      const [count, setCount] = React.useState(0);
      React.useLayoutEffect(() => {
        if (!isLoaded) {
          return;
        }
        setCount(count + 1);
      }, [isLoaded, count]);
      return null;
    }

    await render(<Loop />);
    store.load();
    await idle();

    expect(errors).toEqual([
      expect.stringContaining('Maximum update depth exceeded'),
    ]);
  });
});
