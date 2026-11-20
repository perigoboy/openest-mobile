const React = require("react");
const { View } = require("react-native");

// Builder encadeável: qualquer método de configuração (activeOffsetX,
// failOffsetY, onStart, onUpdate, onEnd, onFinalize...) devolve o próprio
// gesto. Callbacks ficam em `handlers` e opções em `config`, e o último gesto
// criado fica em `__getLastGesture()` para os testes simularem o arraste.
let lastGesture = null;

const createGesture = () => {
  const handlers = {};
  const config = {};
  const gesture = new Proxy(
    { handlers, config },
    {
      get(target, prop) {
        if (prop in target) return target[prop];
        if (typeof prop !== "string") return undefined;
        return (arg) => {
          if (prop.startsWith("on")) handlers[prop] = arg;
          else config[prop] = arg;
          return gesture;
        };
      },
    }
  );
  lastGesture = gesture;
  return gesture;
};

module.exports = {
  GestureHandlerRootView: View,
  GestureDetector: ({ children }) =>
    React.createElement(React.Fragment, null, children),
  Gesture: {
    Pan: createGesture,
  },
  __getLastGesture: () => lastGesture,
};
