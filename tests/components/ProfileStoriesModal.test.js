// "Ver foto de perfil" no Chat: fotos em tela cheia no padrão Stories.
//
// Todos os testes usam timers falsos (a barra é uma animação de 4,5 s).
// Não misture com timers reais neste arquivo: trocar de falso para real entre
// testes deixava a espera da Testing Library (findBy/waitFor) presa num laço.
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import ProfileStoriesModal, { STORY_DURATION_MS } from "../../src/components/ProfileStoriesModal";
import { ThemeProvider } from "../../src/contexts/ThemeContext";
import { fetchConversationProfile } from "../../src/services/conversations";

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return { Ionicons: (p) => React.createElement(Text, p, p.name) };
});
jest.mock("../../src/services/conversations", () => ({ fetchConversationProfile: jest.fn() }));

const FOTOS = ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg", "https://cdn.test/c.jpg"];
const perfil = (extra = {}) => ({
  id: "u2", name: "Ana Lima", relationship_label: "Casal", photos: FOTOS, foto_url: FOTOS[0], ...extra,
});

// Deixa a busca do perfil (promessa) terminar.
const resolverBusca = () => act(async () => {});

async function abrir(props = {}) {
  const onClose = jest.fn();
  render(
    <ThemeProvider initialMode="dark">
      <ProfileStoriesModal
        visible
        conversationId={17}
        contactName="Ana Lima"
        contactPhoto={FOTOS[0]}
        onClose={onClose}
        {...props}
      />
    </ThemeProvider>
  );
  await resolverBusca();
  return { onClose };
}

// Posição atual (1, 2, 3…) — vem do accessibilityValue do modal.
const posicao = () => screen.getByTestId("profile-stories-modal").props.accessibilityValue?.now;
// A barra só anda com a foto ativa carregada.
const carregarAtiva = () => fireEvent(screen.getByTestId("stories-photo"), "load");
const avancar = (ms) => act(() => { jest.advanceTimersByTime(ms); });

beforeEach(() => {
  jest.useFakeTimers();
  fetchConversationProfile.mockReset();
});

afterEach(() => {
  act(() => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
});

describe("ProfileStoriesModal", () => {
  it("fechado: não renderiza nem busca o perfil", async () => {
    await abrir({ visible: false });
    expect(screen.queryByTestId("profile-stories-modal")).toBeNull();
    expect(fetchConversationProfile).not.toHaveBeenCalled();
  });

  it("enquanto carrega mostra o indicador; depois, uma barrinha por foto", async () => {
    let entregar;
    fetchConversationProfile.mockReturnValue(new Promise((resolve) => { entregar = resolve; }));
    await abrir();
    expect(screen.getByTestId("stories-loading")).toBeTruthy();
    expect(screen.queryAllByTestId("stories-bar")).toHaveLength(0);

    await act(async () => { entregar(perfil()); });
    expect(screen.getAllByTestId("stories-bar")).toHaveLength(3);
  });

  it("topo: avatar, nome e badge do formato de relacionamento", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    await abrir();

    expect(fetchConversationProfile).toHaveBeenCalledWith(17);
    expect(screen.getByText("Ana Lima")).toBeTruthy();
    expect(screen.getByTestId("stories-relationship")).toHaveTextContent(/Casal/);
    expect(screen.getByLabelText("Foto 1 de 3 de Ana Lima")).toBeTruthy();
    expect(posicao()).toBe(1);
  });

  it("toque à direita avança e à esquerda volta, em loop", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    await abrir();

    fireEvent.press(screen.getByTestId("stories-next"));
    expect(posicao()).toBe(2);
    fireEvent.press(screen.getByTestId("stories-prev"));
    expect(posicao()).toBe(1);
    fireEvent.press(screen.getByTestId("stories-prev"));
    expect(posicao()).toBe(3); // da 1ª volta para a última
    fireEvent.press(screen.getByTestId("stories-next"));
    expect(posicao()).toBe(1); // da última vai para a 1ª
  });

  it("avança sozinha a cada 4,5 s (depois que a foto carrega) e volta ao início", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    await abrir();

    avancar(STORY_DURATION_MS + 500);
    expect(posicao()).toBe(1); // foto ainda não carregou: a barra espera

    carregarAtiva();
    avancar(STORY_DURATION_MS - 300);
    expect(posicao()).toBe(1);
    avancar(400);
    expect(posicao()).toBe(2);

    carregarAtiva();
    avancar(STORY_DURATION_MS + 100);
    expect(posicao()).toBe(3);
    carregarAtiva();
    avancar(STORY_DURATION_MS + 100);
    expect(posicao()).toBe(1); // loop
  });

  it("segurar pausa (sem trocar de foto) e soltar retoma de onde parou", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    await abrir();
    carregarAtiva();

    avancar(2000);
    const zona = screen.getByTestId("stories-next");
    fireEvent(zona, "pressIn");
    avancar(STORY_DURATION_MS * 2);
    expect(posicao()).toBe(1); // pausado

    fireEvent(zona, "longPress"); // segurou: não é toque, não troca
    fireEvent(zona, "pressOut");
    expect(posicao()).toBe(1);

    avancar(STORY_DURATION_MS - 2000 - 300);
    expect(posicao()).toBe(1);
    avancar(600); // completa os 4,5 s somando antes + depois da pausa
    expect(posicao()).toBe(2);
  });

  it("com 1 foto: uma barra cheia e parada; toques não trocam", async () => {
    fetchConversationProfile.mockResolvedValue(perfil({ photos: [FOTOS[0]] }));
    await abrir();
    carregarAtiva();

    expect(screen.getAllByTestId("stories-bar")).toHaveLength(1);
    expect(screen.getByTestId("stories-bar-done")).toBeTruthy();
    expect(screen.queryByTestId("stories-bar-active")).toBeNull();
    fireEvent.press(screen.getByTestId("stories-next"));
    avancar(STORY_DURATION_MS * 2);
    expect(posicao()).toBe(1);
  });

  it("sem fotos: aviso elegante com as iniciais e nenhuma barrinha", async () => {
    fetchConversationProfile.mockResolvedValue(perfil({ photos: [], foto_url: null }));
    await abrir({ contactPhoto: null });

    expect(screen.getByTestId("stories-empty")).toBeTruthy();
    expect(screen.getByText("Ana Lima ainda não adicionou fotos")).toBeTruthy();
    expect(screen.queryAllByTestId("stories-bar")).toHaveLength(0);
    expect(screen.getAllByText("AL").length).toBeGreaterThan(0); // iniciais
  });

  it("erro ao carregar: avisa e deixa tentar de novo", async () => {
    fetchConversationProfile
      .mockRejectedValueOnce(new Error("Network Error"))
      .mockResolvedValueOnce(perfil());
    const erro = jest.spyOn(console, "error").mockImplementation(() => {});
    await abrir();

    expect(screen.getByTestId("stories-error")).toBeTruthy();
    fireEvent.press(screen.getByTestId("stories-retry"));
    await resolverBusca();
    expect(screen.getAllByTestId("stories-bar")).toHaveLength(3);
    expect(fetchConversationProfile).toHaveBeenCalledTimes(2);
    erro.mockRestore();
  });

  it("X fecha e volta para a conversa", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    const { onClose } = await abrir();

    fireEvent.press(screen.getByLabelText("Fechar fotos e voltar para a conversa"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
