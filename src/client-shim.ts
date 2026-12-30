import type { GasLocation, GasLocationInit } from './types.js';

export interface ClientShimConfig {
  bridgeName: string;
  hostOrigin: string;
  maxConcurrentCalls: number;
  location: GasLocation;
}

export function normalizeLocationInit(init?: GasLocationInit): GasLocation {
  const parameter: Record<string, string> = {};
  const parameters: Record<string, string[]> = {};

  if (init?.parameters) {
    for (const [key, values] of Object.entries(init.parameters)) {
      const cloned = values.map((v) => String(v));
      parameters[key] = cloned;
      if (cloned.length > 0) {
        parameter[key] = cloned[0];
      }
    }
  }

  if (init?.parameter) {
    for (const [key, value] of Object.entries(init.parameter)) {
      const str = String(value);
      parameter[key] = str;
      if (!Object.hasOwn(parameters, key)) {
        parameters[key] = [str];
      }
    }
  }

  const rawHash = init?.hash ?? '';
  const hash = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;

  return { parameter, parameters, hash };
}

function escapeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function createClientShimScript(config: ClientShimConfig): string {
  const serializedConfig = escapeJsonForScript(config);

  return `<script data-playwright-gas-shim="true">(function () {
  var CONFIG = ${serializedConfig};
  var inFlightCount = 0;

  var hostState = {
    closed: false,
    width: undefined,
    height: undefined,
    editorFocused: false,
    origin: CONFIG.hostOrigin
  };
  var historyLog = [];
  var historyChangeHandler = null;
  var currentLocation = {
    parameter: Object.assign({}, CONFIG.location.parameter),
    parameters: JSON.parse(JSON.stringify(CONFIG.location.parameters)),
    hash: CONFIG.location.hash
  };

  window.__playwrightGasHostState = hostState;
  window.__playwrightGasHistoryLog = historyLog;

  function defineOwnDataProp(target, key, value) {
    Object.defineProperty(target, key, {
      value: value,
      enumerable: true,
      writable: true,
      configurable: true
    });
  }

  function cloneSnapshot(value) {
    if (value === undefined || value === null) {
      return null;
    }
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(value);
      } catch (_e) {
        // Fallback to JSON cloning for non-structured-cloneable values
      }
    }
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (_e) {
      return value;
    }
  }

  function isPlainObject(value) {
    if (Object.prototype.toString.call(value) !== '[object Object]') {
      return false;
    }
    var proto = Object.getPrototypeOf(value);
    if (proto === null) {
      return true;
    }
    return Object.getPrototypeOf(proto) === null;
  }

  function serializeFormElement(form) {
    var formData = new FormData(form);
    var result = Object.create(null);
    var keys = [];
    formData.forEach(function (value, key) {
      var serialized =
        typeof File !== 'undefined' && value instanceof File
          ? value.name === '' && value.size === 0
            ? ''
            : { name: value.name, type: value.type, size: value.size }
          : String(value);
      if (!(key in result)) {
        result[key] = serialized;
        keys.push(key);
      } else if (Array.isArray(result[key])) {
        result[key].push(serialized);
      } else {
        result[key] = [result[key], serialized];
      }
    });
    var plain = {};
    for (var i = 0; i < keys.length; i++) {
      defineOwnDataProp(plain, keys[i], result[keys[i]]);
    }
    return plain;
  }

  function validateAndNormalizeArg(value, propKey, seen) {
    if (value === null || value === undefined) {
      return null;
    }
    var t = typeof value;
    if (t === 'boolean' || t === 'string') {
      return value;
    }
    if (t === 'number') {
      if (Number.isNaN(value) || !Number.isFinite(value)) {
        return null;
      }
      return Object.is(value, -0) ? 0 : value;
    }
    if (t === 'bigint') {
      throw new Error('Unknown type: bigint');
    }
    if (t === 'function' || t === 'symbol') {
      throw new TypeError('Failed due to illegal value in property: ' + propKey);
    }
    if (value instanceof Date) {
      throw new TypeError('Failed due to illegal value in property: ' + propKey);
    }
    if (value instanceof RegExp || value instanceof Map || value instanceof Set) {
      throw new TypeError('Failed due to illegal value in property: ' + propKey);
    }
    if (
      (typeof ArrayBuffer !== 'undefined' && value instanceof ArrayBuffer) ||
      (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(value))
    ) {
      throw new TypeError('Failed due to illegal value in property: ' + propKey);
    }
    if (typeof Node !== 'undefined' && value instanceof Node) {
      throw new TypeError('Failed due to illegal value in property: ' + propKey);
    }
    if (seen.has(value)) {
      throw new TypeError('Failed due to circular reference.');
    }

    seen.add(value);
    try {
      if (Array.isArray(value)) {
        var arr = [];
        for (var i = 0; i < value.length; i++) {
          if (!(i in value) || value[i] === undefined) {
            arr.push(null);
          } else {
            arr.push(validateAndNormalizeArg(value[i], String(i), seen));
          }
        }
        return arr;
      }

      if (!isPlainObject(value)) {
        throw new TypeError('Failed due to illegal value in property: ' + propKey);
      }

      var obj = {};
      var keys = Object.keys(value);
      for (var j = 0; j < keys.length; j++) {
        var key = keys[j];
        var propVal = value[key];
        if (propVal === undefined) {
          continue;
        }
        defineOwnDataProp(obj, key, validateAndNormalizeArg(propVal, key, seen));
      }
      return obj;
    } finally {
      seen.delete(value);
    }
  }

  function prepareArgs(rawArgs) {
    if (
      rawArgs.length === 1 &&
      typeof HTMLFormElement !== 'undefined' &&
      rawArgs[0] instanceof HTMLFormElement
    ) {
      return [serializeFormElement(rawArgs[0])];
    }
    var normalized = [];
    for (var i = 0; i < rawArgs.length; i++) {
      if (rawArgs[i] === undefined) {
        normalized.push(null);
      } else {
        normalized.push(validateAndNormalizeArg(rawArgs[i], String(i), new Set()));
      }
    }
    return normalized;
  }

  function dispatchFailure(failureHandler, userObject, err) {
    if (typeof failureHandler === 'function') {
      failureHandler(err, userObject);
      return;
    }
    setTimeout(function () {
      throw err;
    }, 0);
  }

  function createRunner(state) {
    var target = {};
    return new Proxy(target, {
      get: function (_t, prop) {
        if (typeof prop === 'symbol') {
          return undefined;
        }
        if (prop === 'then' || prop === 'toJSON' || prop === 'valueOf' || prop === 'toString') {
          return undefined;
        }
        if (prop === 'withSuccessHandler') {
          return function (fn) {
            return createRunner({
              successHandler: fn,
              failureHandler: state.failureHandler,
              userObject: state.userObject
            });
          };
        }
        if (prop === 'withFailureHandler') {
          return function (fn) {
            return createRunner({
              successHandler: state.successHandler,
              failureHandler: fn,
              userObject: state.userObject
            });
          };
        }
        if (prop === 'withUserObject') {
          return function (obj) {
            return createRunner({
              successHandler: state.successHandler,
              failureHandler: state.failureHandler,
              userObject: obj
            });
          };
        }

        return function () {
          var rawArgs = Array.prototype.slice.call(arguments);
          // Validate synchronously just like real GAS google.script.run
          var normalizedArgs = prepareArgs(rawArgs);
          var fnName = String(prop);

          Promise.resolve().then(function () {
            if (fnName.endsWith('_')) {
              dispatchFailure(
                state.failureHandler,
                state.userObject,
                new Error(
                  'Script function not found: ' +
                    fnName +
                    ' (functions ending with "_" are private in Google Apps Script)'
                )
              );
              return;
            }

            if (inFlightCount >= CONFIG.maxConcurrentCalls) {
              dispatchFailure(
                state.failureHandler,
                state.userObject,
                new Error(
                  'Too many simultaneous google.script.run calls (limit: ' +
                    CONFIG.maxConcurrentCalls +
                    ')'
                )
              );
              return;
            }

            var bridge = window[CONFIG.bridgeName];
            if (typeof bridge !== 'function') {
              dispatchFailure(
                state.failureHandler,
                state.userObject,
                new Error('Playwright GAS bridge is not available')
              );
              return;
            }

            inFlightCount++;
            Promise.resolve(
              bridge(JSON.stringify({ fnName: fnName, args: normalizedArgs }))
            )
              .then(
                function (rawResponse) {
                  inFlightCount--;
                  var response =
                    typeof rawResponse === 'string'
                      ? JSON.parse(rawResponse)
                      : rawResponse;
                  if (response && response.ok) {
                    if (typeof state.successHandler === 'function') {
                      state.successHandler(response.value, state.userObject);
                    }
                  } else {
                    var errInfo = (response && response.error) || {
                      name: 'Error',
                      message: 'Unknown server error'
                    };
                    var err = new Error(errInfo.message || 'Unknown server error');
                    if (errInfo.name) {
                      err.name = errInfo.name;
                    }
                    dispatchFailure(state.failureHandler, state.userObject, err);
                  }
                },
                function (bridgeErr) {
                  inFlightCount--;
                  var err =
                    bridgeErr instanceof Error ? bridgeErr : new Error(String(bridgeErr));
                  dispatchFailure(state.failureHandler, state.userObject, err);
                }
              );
          });
        };
      }
    });
  }

  function updateLocationFromHistory(params, hash) {
    if (params !== undefined && params !== null) {
      var nextParameter = {};
      var nextParameters = {};
      var keys = Object.keys(params);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var val = params[key];
        if (Array.isArray(val)) {
          var arr = val.map(String);
          nextParameters[key] = arr;
          if (arr.length > 0) {
            nextParameter[key] = arr[0];
          }
        } else {
          var str = String(val);
          nextParameter[key] = str;
          nextParameters[key] = [str];
        }
      }
      currentLocation.parameter = nextParameter;
      currentLocation.parameters = nextParameters;
    }
    if (hash !== undefined && hash !== null) {
      var h = String(hash);
      currentLocation.hash = h.startsWith('#') ? h.slice(1) : h;
    }
  }

  window.google = window.google || {};
  window.google.script = {
    run: createRunner({
      successHandler: undefined,
      failureHandler: undefined,
      userObject: undefined
    }),
    host: {
      origin: CONFIG.hostOrigin,
      close: function () {
        hostState.closed = true;
      },
      setWidth: function (width) {
        hostState.width = width;
      },
      setHeight: function (height) {
        hostState.height = height;
      },
      editor: {
        focus: function () {
          hostState.editorFocused = true;
        }
      }
    },
    url: {
      getLocation: function (callback) {
        Promise.resolve().then(function () {
          if (typeof callback === 'function') {
            callback({
              parameter: Object.assign({}, currentLocation.parameter),
              parameters: JSON.parse(JSON.stringify(currentLocation.parameters)),
              hash: currentLocation.hash
            });
          }
        });
      }
    },
    history: {
      push: function (stateObject, params, hash) {
        var entry = {
          action: 'push',
          state: cloneSnapshot(stateObject),
          params: cloneSnapshot(params),
          hash: hash === undefined ? null : hash
        };
        historyLog.push(entry);
        updateLocationFromHistory(params, hash);
      },
      replace: function (stateObject, params, hash) {
        var entry = {
          action: 'replace',
          state: cloneSnapshot(stateObject),
          params: cloneSnapshot(params),
          hash: hash === undefined ? null : hash
        };
        historyLog.push(entry);
        updateLocationFromHistory(params, hash);
      },
      setChangeHandler: function (fn) {
        historyChangeHandler = typeof fn === 'function' ? fn : null;
        window.__playwrightGasHistoryChangeHandler = historyChangeHandler;
      }
    }
  };
})();</script>`;
}
