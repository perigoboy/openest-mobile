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
  shouldCaptureSwipe,
  SWIPE_EXIT_DURATION_MS,
  SWIPE_THRESHOLD,
  SWIPE_VELOCITY_THRESHOLD,
} from "../../src/components/DiscoveryCard";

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
    expect(screen.getByText("Meireles, Fortaleza")).toBeTruthy();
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

describe("DiscoveryCard — regras do swipe", () => {
  it("só captura arraste horizontal dominante acima de 6 px", () => {
    expect(shouldCaptureSwipe({ dx: 4, dy: 0 })).toBe(false);
    expect(shouldCaptureSwipe({ dx: 7, dy: 2 })).toBe(true);
    expect(shouldCaptureSwipe({ dx: -7, dy: 2 })).toBe(true);
    expect(shouldCaptureSwipe({ dx: 10, dy: 30 })).toBe(false);
  });

  it("dx > 110 curte, dx < -110 passa, meio-termo volta ao centro", () => {
    expect(resolveSwipe(SWIPE_THRESHOLD + 1, 0)).toBe("like");
    expect(resolveSwipe(-SWIPE_THRESHOLD - 1, 0)).toBe("pass");
    expect(resolveSwipe(60, 0)).toBeNull();
    expect(resolveSwipe(-60, 0)).toBeNull();
  });

  it("flick rápido completa só no mesmo sentido do arraste", () => {
    expect(resolveSwipe(40, SWIPE_VELOCITY_THRESHOLD)).toBe("like");
    expect(resolveSwipe(-40, -SWIPE_VELOCITY_THRESHOLD)).toBe("pass");
    expect(resolveSwipe(-40, SWIPE_VELOCITY_THRESHOLD)).toBeNull();
    expect(resolveSwipe(40, -SWIPE_VELOCITY_THRESHOLD)).toBeNull();
  });
});

describe("DiscoveryCard — dados sem lacunas", () => {
  it("sem idade nem local não mostra '?' nem 'Mora em ,'", () => {
    renderCard({ age: "?", neighborhood: null, city: null, distance: null });
    expect(screen.getByTestId("discovery-name").props.children.join("")).toBe("Juliana Ferraz");
    expect(screen.queryByText(/Mora em/)).toBeNull();
  });

  it("mostra a bio quando existe", () => {
    renderCard({ bio: "Café e trilhas" });
    expect(screen.getByTestId("discovery-bio").props.children).toBe("Café e trilhas");
  });
});

// Simula o dedo de verdade pelos panHandlers do cartão (mesmo caminho do
// PanResponder no aparelho), com o histórico de toques que ele lê.
function criarDedo(card) {
  let t = 0;
  const bank = [{
    touchActive: true,
    startPageX: 0, startPageY: 0, startTimeStamp: 0,
    currentPageX: 0, currentPageY: 0, currentTimeStamp: 0,
    previousPageX: 0, previousPageY: 0, previousTimeStamp: 0,
  }];
  const history = { numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: 0, touchBank: bank };
  const evento = () => ({ nativeEvent: { touches: [{}], changedTouches: [{}] }, touchHistory: history });
  const mover = (x, y, dt = 16) => {
    t += dt;
    const touch = bank[0];
    Object.assign(touch, {
      previousPageX: touch.currentPageX, previousPageY: touch.currentPageY, previousTimeStamp: touch.currentTimeStamp,
      currentPageX: x, currentPageY: y, currentTimeStamp: t,
    });
    history.mostRecentTimeStamp = t;
  };
  const h = () => card().props;
  return {
    arrastar(passos) {
      act(() => {
        h().onResponderGrant(evento());
        for (const [x, y] of passos) {
          mover(x, y);
          h().onResponderMove(evento());
        }
      });
    },
    capturaria(x, y) {
      mover(x, y);
      // Fase de captura primeiro (é ela que atualiza dx/dy), como no aparelho.
      return h().onMoveShouldSetResponderCapture(evento());
    },
    soltar() {
      act(() => {
        h().onResponderRelease(evento());
      });
    },
  };
}

// Passos lentos (sem flick), terminando em dx.
const lento = (dx) => Array.from({ length: 10 }, (_, i) => [Math.round((dx * (i + 1)) / 10), 0]);

describe("DiscoveryCard — arraste com o dedo (PanResponder)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const card = () => screen.getByTestId("discovery-card");

  it("assume o toque só com arraste horizontal", () => {
    // Um cartão por toque (o PanResponder só zera o gesto ao soltar).
    const vertical = render(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    expect(criarDedo(card).capturaria(2, 40)).toBe(false);
    vertical.unmount();
    render(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    expect(criarDedo(card).capturaria(20, 3)).toBe(true);
  });

  it("arrastar além de 110 px para a direita curte, depois da saída e uma vez só", () => {
    const onSwipe = jest.fn();
    render(<DiscoveryCard profile={PROFILE} onSwipe={onSwipe} />);
    const dedo = criarDedo(card);
    dedo.arrastar(lento(160));
    dedo.soltar();
    expect(onSwipe).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS + 50));
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onSwipe).toHaveBeenCalledWith("like", expect.objectContaining({ id: PROFILE.id }));
  });

  it("arrastar além de 110 px para a esquerda passa", () => {
    const onSwipe = jest.fn();
    render(<DiscoveryCard profile={PROFILE} onSwipe={onSwipe} />);
    const dedo = criarDedo(card);
    dedo.arrastar(lento(-160));
    dedo.soltar();
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS + 50));
    expect(onSwipe).toHaveBeenCalledWith("pass", expect.objectContaining({ id: PROFILE.id }));
  });

  it("arraste curto volta ao centro e o cartão continua arrastável", () => {
    const onSwipe = jest.fn();
    render(<DiscoveryCard profile={PROFILE} onSwipe={onSwipe} />);
    const dedo = criarDedo(card);
    dedo.arrastar(lento(60));
    dedo.soltar();
    act(() => jest.advanceTimersByTime(1000));
    expect(onSwipe).not.toHaveBeenCalled();

    const dedo2 = criarDedo(card);
    dedo2.arrastar(lento(-200));
    dedo2.soltar();
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS + 50));
    expect(onSwipe).toHaveBeenCalledWith("pass", expect.objectContaining({ id: PROFILE.id }));
  });

  it("um novo arraste durante a saída é ignorado", () => {
    const onSwipe = jest.fn();
    render(<DiscoveryCard profile={PROFILE} onSwipe={onSwipe} />);
    const dedo = criarDedo(card);
    dedo.arrastar(lento(200));
    dedo.soltar();
    expect(criarDedo(card).capturaria(-40, 0)).toBe(false);
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS + 50));
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onSwipe).toHaveBeenCalledWith("like", expect.objectContaining({ id: PROFILE.id }));
  });
});

describe("DiscoveryCard — botões fazem a mesma saída", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("ref.swipe chama onSwipe só depois da saída e uma única vez", () => {
    const onSwipe = jest.fn();
    const ref = React.createRef();
    render(<DiscoveryCard ref={ref} profile={PROFILE} onSwipe={onSwipe} />);

    act(() => {
      ref.current.swipe("like");
      ref.current.swipe("like"); // toque duplo durante a saída é ignorado
      ref.current.swipe("pass");
    });
    expect(onSwipe).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS + 50));
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onSwipe).toHaveBeenCalledWith("like", expect.objectContaining({ id: PROFILE.id }));
  });

  it("renderiza os selos CURTI e PASSAR", () => {
    render(<DiscoveryCard profile={PROFILE} onSwipe={jest.fn()} />);
    expect(screen.getByTestId("discovery-stamp-like")).toBeTruthy();
    expect(screen.getByTestId("discovery-stamp-pass")).toBeTruthy();
    expect(screen.getByText("CURTI")).toBeTruthy();
    expect(screen.getByText("PASSAR")).toBeTruthy();
  });
});

describe("DiscoveryCard — robustez da saída", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("desmontar no meio da saída não chama onSwipe (não age sobre outro perfil)", () => {
    const onSwipe = jest.fn();
    const ref = React.createRef();
    const view = render(<DiscoveryCard ref={ref} profile={PROFILE} onSwipe={onSwipe} />);
    act(() => ref.current.swipe("like"));
    view.unmount();
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS + 100));
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("avisa o início da saída (onSwipeStart) e entrega o perfil no fim", () => {
    const onSwipe = jest.fn();
    const onSwipeStart = jest.fn();
    const ref = React.createRef();
    render(<DiscoveryCard ref={ref} profile={PROFILE} onSwipe={onSwipe} onSwipeStart={onSwipeStart} />);
    act(() => ref.current.swipe("pass"));
    expect(onSwipeStart).toHaveBeenCalledWith("pass");
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS + 50));
    expect(onSwipe).toHaveBeenCalledWith("pass", expect.objectContaining({ id: PROFILE.id }));
  });

  it("direção inválida não anima nem trava o cartão", () => {
    const onSwipe = jest.fn();
    const ref = React.createRef();
    render(<DiscoveryCard ref={ref} profile={PROFILE} onSwipe={onSwipe} />);
    act(() => {
      expect(ref.current.swipe("superlike")).toBe(false);
    });
    act(() => {
      expect(ref.current.swipe("like")).toBe(true);
    });
    act(() => jest.advanceTimersByTime(SWIPE_EXIT_DURATION_MS + 50));
    expect(onSwipe).toHaveBeenCalledTimes(1);
  });

  it("perfil sem foto não quebra o cartão", () => {
    render(<DiscoveryCard profile={{ ...PROFILE, photo: undefined, name: "Sem Foto", age: null }} />);
    expect(screen.getByTestId("discovery-name").props.children.join("")).toBe("Sem Foto");
  });
});
