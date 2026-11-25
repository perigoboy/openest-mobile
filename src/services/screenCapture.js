// Controle do bloqueio de captura de tela (expo-screen-capture).
//
// Problema: o bloqueio (FLAG_SECURE no Android) fica na JANELA NATIVA, mas o
// expo-screen-capture lembra quem pediu o bloqueio numa variável do JS. Se o
// JS recarrega com a foto de visualização única aberta (r no Expo Go, fast
// refresh, erro), essa memória zera e ninguém mais tira o bloqueio: a tela
// do app inteiro fica PRETA ao gravar/espelhar até matar o Expo Go.
//
// Solução:
//   - installScreenCaptureGuard(): ao abrir o app e ao voltar para ele, libera
//     a captura se nenhuma tela protegida estiver aberta (limpa o resto).
//   - useProtectedScreen(): bloqueia SÓ enquanto a tela protegida existe, com
//     chave própria e sem a corrida "liberou antes de terminar de bloquear".
//   - EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE=true desliga a proteção (apresentação
//     com espelhamento de tela).
import { useEffect } from "react";
import { AppState } from "react-native";
import * as ScreenCapture from "expo-screen-capture";

export const VIEW_ONCE_CAPTURE_KEY = "view-once";

let protectedScreens = 0;

export function isCaptureProtectionDisabled() {
  return process.env.EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE === "true";
}

export const getProtectedScreenCount = () => protectedScreens;

async function isAvailable() {
  try {
    if (typeof ScreenCapture.isAvailableAsync !== "function") return true;
    return await ScreenCapture.isAvailableAsync();
  } catch {
    return false;
  }
}

function warn(message, error) {
  if (__DEV__) console.warn(`[screen-capture] ${message}:`, error?.message || error);
}

// Libera a captura na janela nativa, se nenhuma tela protegida estiver aberta.
// Devolve true quando liberou.
export async function resetScreenCaptureAsync() {
  if (protectedScreens > 0) return false;
  if (!(await isAvailable())) return false;
  try {
    // Sem chaves ativas no JS, isto chama o nativo e remove o FLAG_SECURE.
    await ScreenCapture.allowScreenCaptureAsync(VIEW_ONCE_CAPTURE_KEY);
    await ScreenCapture.allowScreenCaptureAsync();
    return true;
  } catch (error) {
    warn("não foi possível liberar a captura", error);
    return false;
  }
}

// Chamado uma vez no App.js. Devolve a função que remove o listener.
export function installScreenCaptureGuard() {
  resetScreenCaptureAsync();
  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") resetScreenCaptureAsync();
  });
  return () => subscription?.remove?.();
}

// Bloqueia print/gravação enquanto o componente estiver montado.
export function useProtectedScreen(active = true) {
  useEffect(() => {
    if (!active || isCaptureProtectionDisabled()) return undefined;
    protectedScreens += 1;
    let released = false;
    let blocking = null;

    blocking = isAvailable()
      .then((ok) => (ok && !released ? ScreenCapture.preventScreenCaptureAsync(VIEW_ONCE_CAPTURE_KEY) : null))
      .catch((error) => warn("não foi possível bloquear a captura", error));

    return () => {
      released = true;
      protectedScreens = Math.max(0, protectedScreens - 1);
      // Espera o bloqueio terminar para não liberar ANTES dele (senão ficaria preso).
      Promise.resolve(blocking)
        .then(() => ScreenCapture.allowScreenCaptureAsync(VIEW_ONCE_CAPTURE_KEY))
        .catch((error) => warn("não foi possível liberar a captura", error))
        .finally(() => resetScreenCaptureAsync());
    };
  }, [active]);
}
