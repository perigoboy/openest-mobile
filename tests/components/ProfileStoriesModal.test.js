// "Ver foto de perfil" no Chat: fotos em tela cheia no padrão Stories.
//
// Todos os testes usam timers falsos (a barra é uma animação de 4,5 s).
// Não misture com timers reais neste arquivo: trocar de falso para real entre
// testes deixava a espera da Testing Library (findBy/waitFor) presa num laço.
import React from "react";
import { Image, Modal, StyleSheet } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import ProfileStoriesModal, {
  STORY_ASPECT,
  STORY_DURATION_MS,
  fitContain,
  storyFrame,
} from "../../src/components/ProfileStoriesModal";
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

describe("formato de story (9:16) sem zoom", () => {
  const perto = (valor, esperado) => expect(valor).toBeCloseTo(esperado, 1);

  it("celular alto: área 9:16 com a largura toda, logo abaixo da barra de status", () => {
    const f = storyFrame({ width: 390, height: 844 }, { top: 24, bottom: 48 });
    perto(f.width, 390);
    perto(f.height, 390 / STORY_ASPECT); // 693,3
    perto(f.left, 0);
    perto(f.top, 24);
    expect(f.top + f.height).toBeLessThanOrEqual(844 - 48); // não entra na barra de navegação
  });

  it("tela mais baixa (16:9) e tablet: a maior área 9:16 que cabe, centralizada", () => {
    const baixa = storyFrame({ width: 360, height: 640 }, { top: 24, bottom: 48 });
    perto(baixa.height, 568);
    perto(baixa.width, 568 * STORY_ASPECT);
    perto(baixa.left, (360 - baixa.width) / 2);

    const tablet = storyFrame({ width: 800, height: 1280 }, { top: 24, bottom: 24 });
    perto(tablet.width / tablet.height, STORY_ASPECT);
    expect(tablet.width).toBeLessThanOrEqual(800);
    perto(tablet.left, (800 - tablet.width) / 2);
  });

  it("tela deitada e tamanho zero não quebram", () => {
    const deitada = storyFrame({ width: 844, height: 390 }, { left: 44, right: 44 });
    perto(deitada.height, 390);
    perto(deitada.width, 390 * STORY_ASPECT);
    const zero = storyFrame({ width: 0, height: 0 });
    expect(zero.width).toBe(0);
    expect(zero.height).toBe(0);
  });

  it("a foto cabe INTEIRA: retrato 3:4, paisagem, 9:16 e quadrada", () => {
    const area = { width: 390, height: 390 / STORY_ASPECT };

    const retrato = fitContain(area, { width: 3000, height: 4000 });
    perto(retrato.width, 390);
    perto(retrato.height, 520);
    perto(retrato.top, (area.height - 520) / 2);

    const paisagem = fitContain(area, { width: 4000, height: 3000 });
    perto(paisagem.width, 390);
    perto(paisagem.height, 292.5);

    const story = fitContain(area, { width: 1080, height: 1920 });
    perto(story.width, area.width);
    perto(story.height, area.height); // já está no formato: preenche tudo

    const quadrada = fitContain(area, { width: 1000, height: 1000 });
    perto(quadrada.width, 390);
    perto(quadrada.height, 390);

    for (const foto of [retrato, paisagem, story, quadrada]) {
      expect(foto.width).toBeLessThanOrEqual(area.width + 0.01);
      expect(foto.height).toBeLessThanOrEqual(area.height + 0.01);
    }
    expect(fitContain(area, null)).toBeNull();
    expect(fitContain(area, { width: 0, height: 10 })).toBeNull();
  });

  it("no modal: antes de carregar usa 'contain'; carregada, a caixa tem a proporção exata da foto", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    await abrir();

    const foto = () => screen.getByTestId("stories-photo");
    expect(foto().props.resizeMode).toBe("contain");

    fireEvent(foto(), "load", { nativeEvent: { source: { width: 900, height: 1200 } } });
    const estilo = StyleSheet.flatten(foto().props.style);
    const area = StyleSheet.flatten(screen.getByTestId("stories-frame").props.style);
    perto(estilo.height / estilo.width, 1200 / 900); // nada cortado
    expect(estilo.width).toBeLessThanOrEqual(area.width + 0.01);
    expect(estilo.height).toBeLessThanOrEqual(area.height + 0.01);
    perto(area.width / area.height, STORY_ASPECT);
    expect(estilo.borderRadius).toBeGreaterThan(0);
  });

  it("fundo: a própria foto ativa, desfocada, atrás da área 9:16", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    await abrir();

    const fundo = () => screen.getByTestId("stories-backdrop").findAllByType(Image)[0];
    expect(fundo().props.source).toEqual({ uri: FOTOS[0] });
    expect(fundo().props.blurRadius).toBeGreaterThan(0);

    fireEvent.press(screen.getByTestId("stories-next"));
    expect(fundo().props.source).toEqual({ uri: FOTOS[1] });
  });
});

describe("casos de erro e bordas", () => {
  it("perfil que não existe mais (404): aviso claro, sem 'tentar de novo'", async () => {
    const erro = jest.spyOn(console, "error").mockImplementation(() => {});
    fetchConversationProfile.mockRejectedValue({ response: { status: 404 }, message: "Request failed with status code 404" });
    await abrir();

    expect(screen.getByTestId("stories-gone")).toBeTruthy();
    expect(screen.getByText("Este perfil não está mais disponível")).toBeTruthy();
    expect(screen.queryByTestId("stories-retry")).toBeNull();
    expect(screen.getByTestId("stories-close")).toBeTruthy(); // dá para sair
    erro.mockRestore();
  });

  it("foto que falha ao carregar: mostra as iniciais e a barra continua", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    await abrir();

    fireEvent(screen.getByTestId("stories-photo"), "error");
    expect(screen.getByTestId("stories-photo-failed")).toBeTruthy();
    avancar(STORY_DURATION_MS + 100);
    expect(posicao()).toBe(2); // não travou na foto quebrada
  });

  it("botão voltar do Android fecha o modal", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    const { onClose } = await abrir();

    act(() => { screen.UNSAFE_getByType(Modal).props.onRequestClose(); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("fechar antes da resposta chegar não quebra nada", async () => {
    let entregar;
    fetchConversationProfile.mockReturnValue(new Promise((resolve) => { entregar = resolve; }));
    const erro = jest.spyOn(console, "error").mockImplementation(() => {});
    const props = { conversationId: 17, contactName: "Ana Lima", onClose: jest.fn() };
    const { rerender } = render(
      <ThemeProvider initialMode="dark"><ProfileStoriesModal visible {...props} /></ThemeProvider>
    );
    rerender(<ThemeProvider initialMode="dark"><ProfileStoriesModal visible={false} {...props} /></ThemeProvider>);
    await act(async () => { entregar(perfil()); });
    expect(screen.queryByTestId("profile-stories-modal")).toBeNull();
    expect(erro).not.toHaveBeenCalled();
    erro.mockRestore();
  });

  it("reabrir começa de novo na 1ª foto e busca as fotos de novo", async () => {
    fetchConversationProfile.mockResolvedValue(perfil());
    const props = { conversationId: 17, contactName: "Ana Lima", onClose: jest.fn() };
    const { rerender } = render(
      <ThemeProvider initialMode="dark"><ProfileStoriesModal visible {...props} /></ThemeProvider>
    );
    await resolverBusca();
    fireEvent.press(screen.getByTestId("stories-next"));
    expect(posicao()).toBe(2);

    rerender(<ThemeProvider initialMode="dark"><ProfileStoriesModal visible={false} {...props} /></ThemeProvider>);
    rerender(<ThemeProvider initialMode="dark"><ProfileStoriesModal visible {...props} /></ThemeProvider>);
    await resolverBusca();
    expect(posicao()).toBe(1);
    expect(fetchConversationProfile).toHaveBeenCalledTimes(2);
  });

  it("avatar gerado (ui-avatars) não é usado como foto: aparecem as iniciais", async () => {
    let entregar;
    fetchConversationProfile.mockReturnValue(new Promise((resolve) => { entregar = resolve; }));
    await abrir({ contactPhoto: "https://ui-avatars.com/api/?name=Ana" });

    const uris = screen.UNSAFE_queryAllByType(Image).map((img) => img.props.source?.uri || "");
    expect(uris.some((uri) => /ui-avatars/.test(uri))).toBe(false);
    expect(screen.getAllByText("AL").length).toBeGreaterThan(0);
    await act(async () => { entregar(perfil({ photos: [], foto_url: null })); });
  });

  it("muitas fotos (6) e nome longo: uma barra por foto e o nome em 1 linha", async () => {
    const seis = Array.from({ length: 6 }, (_, i) => `https://cdn.test/${i}.jpg`);
    const nome = "Maria Eduarda Cavalcanti de Albuquerque Figueiredo";
    fetchConversationProfile.mockResolvedValue(perfil({ name: nome, photos: seis, foto_url: seis[0] }));
    await abrir();

    expect(screen.getAllByTestId("stories-bar")).toHaveLength(6);
    expect(screen.getByText(nome).props.numberOfLines).toBe(1);
    expect(screen.getByLabelText(`Foto 1 de 6 de ${nome}`)).toBeTruthy();
  });
});
