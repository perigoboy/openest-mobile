// Tela preta ao gravar/espelhar: bloqueio de captura (FLAG_SECURE) que
// sobrava depois de um reload do JS no Expo Go.
import React from "react";
import { AppState } from "react-native";
import { act, render } from "@testing-library/react-native";
import * as ScreenCapture from "expo-screen-capture";
import {
  VIEW_ONCE_CAPTURE_KEY,
  getProtectedScreenCount,
  installScreenCaptureGuard,
  resetScreenCaptureAsync,
  useProtectedScreen,
} from "../../src/services/screenCapture";

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

function Protegida({ active = true }) {
  useProtectedScreen(active);
  return null;
}

const ORIGINAL = process.env.EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE;

beforeEach(() => {
  jest.clearAllMocks();
  ScreenCapture.isAvailableAsync.mockResolvedValue(true);
  ScreenCapture.preventScreenCaptureAsync.mockResolvedValue(undefined);
  ScreenCapture.allowScreenCaptureAsync.mockResolvedValue(undefined);
  delete process.env.EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE;
});
afterAll(() => { process.env.EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE = ORIGINAL; });

describe("installScreenCaptureGuard", () => {
  it("ao abrir o app libera a captura (limpa bloqueio que sobrou de um reload)", async () => {
    const remove = jest.fn();
    jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove });
    const uninstall = installScreenCaptureGuard();
    await flush();
    expect(ScreenCapture.allowScreenCaptureAsync).toHaveBeenCalledWith();
    uninstall();
    expect(remove).toHaveBeenCalled();
  });

  it("ao voltar para o app (active) libera de novo", async () => {
    let listener;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_e, fn) => { listener = fn; return { remove: jest.fn() }; });
    installScreenCaptureGuard();
    await flush();
    ScreenCapture.allowScreenCaptureAsync.mockClear();
    await act(async () => { listener("background"); });
    expect(ScreenCapture.allowScreenCaptureAsync).not.toHaveBeenCalled();
    await act(async () => { listener("active"); });
    await flush();
    expect(ScreenCapture.allowScreenCaptureAsync).toHaveBeenCalled();
  });

  it("módulo indisponível ou com erro não quebra o app", async () => {
    ScreenCapture.isAvailableAsync.mockResolvedValueOnce(false);
    await expect(resetScreenCaptureAsync()).resolves.toBe(false);
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    ScreenCapture.allowScreenCaptureAsync.mockRejectedValueOnce(new Error("sem activity"));
    await expect(resetScreenCaptureAsync()).resolves.toBe(false);
    warn.mockRestore();
  });
});

describe("useProtectedScreen (foto de visualização única)", () => {
  it("bloqueia ao abrir e libera ao fechar", async () => {
    const view = render(<Protegida />);
    await flush();
    expect(ScreenCapture.preventScreenCaptureAsync).toHaveBeenCalledWith(VIEW_ONCE_CAPTURE_KEY);
    expect(getProtectedScreenCount()).toBe(1);

    view.unmount();
    await flush();
    expect(ScreenCapture.allowScreenCaptureAsync).toHaveBeenCalledWith(VIEW_ONCE_CAPTURE_KEY);
    expect(getProtectedScreenCount()).toBe(0);
  });

  it("não libera ANTES do bloqueio terminar (senão a tela ficaria presa em preto)", async () => {
    const ordem = [];
    let terminarBloqueio;
    ScreenCapture.preventScreenCaptureAsync.mockImplementationOnce(
      () => new Promise((resolve) => { terminarBloqueio = () => { ordem.push("prevent"); resolve(); }; })
    );
    ScreenCapture.allowScreenCaptureAsync.mockImplementation(async (key) => { ordem.push(`allow:${key ?? "default"}`); });

    const view = render(<Protegida />);
    await flush();
    view.unmount(); // fecha antes de o bloqueio nativo responder
    await flush();
    expect(ordem).toEqual([]);

    await act(async () => terminarBloqueio());
    await flush();
    expect(ordem[0]).toBe("prevent");
    expect(ordem).toContain(`allow:${VIEW_ONCE_CAPTURE_KEY}`);
  });

  it("o guard não libera enquanto a foto protegida está aberta", async () => {
    render(<Protegida />);
    await flush();
    ScreenCapture.allowScreenCaptureAsync.mockClear();
    await expect(resetScreenCaptureAsync()).resolves.toBe(false);
    expect(ScreenCapture.allowScreenCaptureAsync).not.toHaveBeenCalled();
  });

  it("EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE=true desliga a proteção (apresentação)", async () => {
    process.env.EXPO_PUBLIC_ALLOW_SCREEN_CAPTURE = "true";
    const view = render(<Protegida />);
    await flush();
    expect(ScreenCapture.preventScreenCaptureAsync).not.toHaveBeenCalled();
    view.unmount();
  });
});
