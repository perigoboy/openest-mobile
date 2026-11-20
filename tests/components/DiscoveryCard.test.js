// tests/components/DiscoveryCard.test.js
// T029 — cartão da tela de Descoberta: foto (ImageBackground ocupando 80% da
// tela), gradiente escuro na base, nome e idade com excelência visual.

import React from "react";
import { Dimensions } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import { LinearGradient } from "expo-linear-gradient";
import DiscoveryCard, {
  CARD_SCREEN_RATIO,
  resolveSwipe,
  SWIPE_ACTIVE_OFFSET,
  SWIPE_EXIT_DURATION_MS,
  SWIPE_FAIL_OFFSET_Y,
  SWIPE_VELOCITY_THRESHOLD,
} from "../../src/components/DiscoveryCard";
import { __getLastGesture } from "react-native-gesture-handler";

// Módulos nativos que não rodam no Jest (mesmos mocks dos testes das telas).
jest.mock("expo-linear-gradient", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    LinearGradient: ({ children, ...props }) => React.createElement(View, props, children),
  };
});

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");
  const Icon = (props) => React.createElement(Text, props, "icon");
  return { Ionicons: Icon };
});

const PROFILE = {
  id: "proto-juliana",
  name: "Juliana Ferraz",
  age: 26,
  neighborhood: "Meireles",
  city: "Fortaleza",
  distance: "0,5 quilômetros",
  kind: "single",
  kindLabel: null,
  photo: "https://example.com/juliana.jpg",
};

function renderCard(overrides = {}) {
  const props = { profile: { ...PROFILE, ...overrides } };
  render(<DiscoveryCard {...props} />);
  return props;
}

describe("DiscoveryCard — conteúdo (T029)", () => {
  it("renderiza a foto do perfil no ImageBackground", () => {
    renderCard();
    expect(screen.getByTestId("discovery-card-image").props.source.uri).toBe(PROFILE.photo);
  });

  it("renderiza nome e idade", () => {
    renderCard();
    const name = screen.getByTestId("discovery-name");
    expect(name.props.children.join("")).toBe("Juliana Ferraz, 26");
  });

  it("renderiza localização e distância", () => {
    renderCard();
    expect(screen.getByText("Mora em Meireles, Fortaleza")).toBeTruthy();
    expect(screen.getByText("0,5 quilômetros")).toBeTruthy();
  });

  it("não renderiza nada sem perfil", () => {
    render(<DiscoveryCard profile={null} />);
    expect(screen.queryByTestId("discovery-card")).toBeNull();
  });
});

describe("DiscoveryCard — layout (T029)", () => {
  it("preenche o espaço disponível com no máximo 80% da altura da tela", () => {
    renderCard();
    const expected = Math.round(Dimensions.get("window").height * CARD_SCREEN_RATIO);
    expect(screen.getByTestId("discovery-card")).toHaveStyle({ flex: 1, maxHeight: expected });
  });

  it("tem gradiente escuro na base sobre a foto", () => {
    renderCard();
    const shade = screen.getByTestId("discovery-shade");
    expect(shade.props.colors).toEqual(["transparent", "rgba(0,0,0,0.85)"]);
  });
});

describe("DiscoveryCard — badge de casal/grupo (T029)", () => {
  it("exibe o badge quando o perfil tem kindLabel", () => {
    renderCard({ kindLabel: "Casal" });
    expect(screen.getByText("Casal")).toBeTruthy();
  });

  it("não exibe badge quando o perfil é single", () => {
    renderCard();
    expect(screen.queryByText("Casal")).toBeNull();
  });
});

describe("DiscoveryCard — gesto de swipe (T032)", () => {
  it("resolveSwipe: arraste curto não completa o swipe", () => {
    expect(resolveSwipe(0, 0, 100)).toBeNull();
    expect(resolveSwipe(40, 0, 100)).toBeNull();
    expect(resolveSwipe(-40, 0, 100)).toBeNull();
  });

  it("resolveSwipe: ultrapassar o threshold completa like (direita) ou pass (esquerda)", () => {
    expect(resolveSwipe(100, 0, 100)).toBe("like");
    expect(resolveSwipe(130, 0, 100)).toBe("like");
    expect(resolveSwipe(-100, 0, 100)).toBe("pass");
  });

  it("resolveSwipe: flick rápido completa mesmo com deslocamento curto", () => {
    expect(resolveSwipe(30, SWIPE_VELOCITY_THRESHOLD, 100)).toBe("like");
    expect(resolveSwipe(-30, -SWIPE_VELOCITY_THRESHOLD, 100)).toBe("pass");
  });

  it("resolveSwipe: velocidade contrária ao arraste não completa o swipe", () => {
    expect(resolveSwipe(-30, SWIPE_VELOCITY_THRESHOLD, 100)).toBeNull();
    expect(resolveSwipe(30, -SWIPE_VELOCITY_THRESHOLD, 100)).toBeNull();
  });

  it("renderiza com onSwipe e os selos CURTIR/PASSAR", () => {
    render(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    expect(screen.getByTestId("discovery-card")).toBeTruthy();
    expect(screen.getByTestId("discovery-stamp-like")).toBeTruthy();
    expect(screen.getByTestId("discovery-stamp-pass")).toBeTruthy();
    expect(screen.getByText("CURTI")).toBeTruthy();
    expect(screen.getByText("PASSAR")).toBeTruthy();
  });
});

describe("DiscoveryCard — botões animam a saída (paridade com o web)", () => {
  it("ref.swipe chama onSwipe só depois da saída e uma única vez", async () => {
    jest.useFakeTimers();
    const onSwipe = jest.fn();
    const ref = React.createRef();
    render(<DiscoveryCard ref={ref} profile={PROFILE} onSwipe={onSwipe} />);

    act(() => {
      ref.current.swipe("like");
      ref.current.swipe("like"); // toque duplo durante a saída é ignorado
    });
    expect(onSwipe).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS);
    });
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onSwipe).toHaveBeenCalledWith("like");
    jest.useRealTimers();
  });

  it("selos CURTI e PASSAR", () => {
    render(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    expect(screen.getByText("CURTI")).toBeTruthy();
    expect(screen.getByText("PASSAR")).toBeTruthy();
  });
});

describe("DiscoveryCard — arraste com o dedo (gesto Pan)", () => {
  const largura = () => Dimensions.get("window").width;

  function arrastar(gesture, translationX, velocityX = 0) {
    act(() => {
      gesture.handlers.onStart({});
      gesture.handlers.onUpdate({ translationX, translationY: 0 });
      gesture.handlers.onEnd({ translationX, velocityX });
      gesture.handlers.onFinalize({}, true);
    });
  }

  afterEach(() => jest.useRealTimers());

  it("só assume arraste horizontal dominante (não rouba toques dos botões do cartão)", () => {
    render(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    const { config } = __getLastGesture();
    expect(config.activeOffsetX).toEqual([-SWIPE_ACTIVE_OFFSET, SWIPE_ACTIVE_OFFSET]);
    expect(config.failOffsetY).toEqual([-SWIPE_FAIL_OFFSET_Y, SWIPE_FAIL_OFFSET_Y]);
  });

  it("o gesto é o mesmo entre renders (não é re-anexado no meio do arraste)", () => {
    const { rerender } = render(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    const primeiro = __getLastGesture();
    rerender(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    expect(__getLastGesture()).toBe(primeiro);
  });

  it("arrastar além do limite para a direita curte, depois da saída e uma vez só", () => {
    jest.useFakeTimers();
    const onSwipe = jest.fn();
    render(<DiscoveryCard profile={PROFILE} onSwipe={onSwipe} />);
    const gesture = __getLastGesture();

    arrastar(gesture, largura() * 0.5);
    arrastar(gesture, largura() * 0.5); // novo arraste durante a saída é ignorado
    expect(onSwipe).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS));
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onSwipe).toHaveBeenCalledWith("like");
  });

  it("arrastar para a esquerda passa", () => {
    jest.useFakeTimers();
    const onSwipe = jest.fn();
    render(<DiscoveryCard profile={PROFILE} onSwipe={onSwipe} />);
    arrastar(__getLastGesture(), -largura() * 0.5);
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS));
    expect(onSwipe).toHaveBeenCalledWith("pass");
  });

  it("arraste curto volta ao centro sem acionar nada e o cartão continua arrastável", () => {
    jest.useFakeTimers();
    const onSwipe = jest.fn();
    render(<DiscoveryCard profile={PROFILE} onSwipe={onSwipe} />);
    const gesture = __getLastGesture();

    arrastar(gesture, 20);
    act(() => jest.advanceTimersByTime(1000));
    expect(onSwipe).not.toHaveBeenCalled();

    // Não ficou travado: o próximo arraste completo funciona.
    arrastar(gesture, largura() * 0.5);
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS));
    expect(onSwipe).toHaveBeenCalledWith("like");
  });

  it("gesto cancelado (sem onEnd) não deixa o cartão preso nem dispara swipe", () => {
    jest.useFakeTimers();
    const onSwipe = jest.fn();
    render(<DiscoveryCard profile={PROFILE} onSwipe={onSwipe} />);
    const gesture = __getLastGesture();
    act(() => {
      gesture.handlers.onStart({});
      gesture.handlers.onUpdate({ translationX: 60, translationY: 10 });
      gesture.handlers.onFinalize({}, false);
    });
    act(() => jest.advanceTimersByTime(1000));
    expect(onSwipe).not.toHaveBeenCalled();

    arrastar(gesture, -largura() * 0.5);
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS));
    expect(onSwipe).toHaveBeenCalledWith("pass");
  });
});

describe("DiscoveryCard — cartão de trás da pilha", () => {
  it("não recebe toque, não tem gesto ativo e ignora ref.swipe", () => {
    jest.useFakeTimers();
    const onSwipe = jest.fn();
    const ref = React.createRef();
    render(<DiscoveryCard ref={ref} profile={PROFILE} depth={1} onSwipe={onSwipe} />);

    const card = screen.getByTestId("discovery-card-1", { includeHiddenElements: true });
    expect(card.props.pointerEvents).toBe("none");
    expect(card.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(__getLastGesture().config.enabled).toBe(false);

    act(() => ref.current.swipe("like"));
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS));
    expect(onSwipe).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("mostra os dados completos do perfil (sem cartão vazio na troca)", () => {
    render(<DiscoveryCard profile={PROFILE} depth={1} />);
    expect(screen.getByTestId("discovery-name-1", { includeHiddenElements: true }).props.children.join("")).toBe("Juliana Ferraz, 26");
    expect(screen.getByTestId("discovery-card-image-1", { includeHiddenElements: true }).props.source.uri).toBe(PROFILE.photo);
  });

  it("o topo tem gesto ativo e recebe toque", () => {
    render(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    expect(screen.getByTestId("discovery-card").props.pointerEvents).toBe("auto");
    expect(__getLastGesture().config.enabled).toBe(true);
  });
});
