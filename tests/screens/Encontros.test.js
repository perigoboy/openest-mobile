import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Alert, Linking, StyleSheet } from "react-native";
import Encontros from "../../src/screens/Encontros";
import { fetchMatches, cancelEncontro, unmatch } from "../../src/services/match";

jest.mock("../../src/services/match", () => ({
  ...jest.requireActual("../../src/services/match"),
  fetchMatches: jest.fn(),
  cancelEncontro: jest.fn(),
  unmatch: jest.fn(),
}));
jest.mock("expo-linear-gradient", () => {
  const { View } = require("react-native");
  return { LinearGradient: View };
});
jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return { Ionicons: (p) => React.createElement(Text, p, p.name) };
});

const AGENDADO = {
  id: "sched-3", rawId: "3", tipo: "agendado", name: "Regis", titulo: "Café",
  photo: "https://res.cloudinary.com/x/r.jpg", local: "Centro", dateTime: "18/11/2026, 15:07",
  status: "Agendado", conversationId: 9, googleUrl: "https://calendar.google.com/calendar/render?x=1",
};
const MATCH = {
  id: "match-abc", rawId: "abc", tipo: "match", name: "Ana", titulo: null, photo: null,
  local: "A combinar via chat", dateTime: null, status: "A combinar", conversationId: 5, googleUrl: null,
};
const COMUNIDADE = {
  id: "comm-12", rawId: "comm-12", tipo: "comunidade", name: "Casais Liberais do Recife", titulo: "Happy hour dos casais",
  photo: null, local: "Recife Antigo", dateTime: "28/11/2026, 21:00", status: "Comunidade",
  conversationId: null, communityId: 7, googleUrl: "https://calendar.google.com/calendar/render?x=2",
};

async function renderScreen(nav = { navigate: jest.fn(), addListener: () => () => {} }) {
  render(<Encontros navigation={nav} />);
  await screen.findByTestId("encontros-list");
  return { nav };
}

beforeEach(() => {
  jest.clearAllMocks();
  fetchMatches.mockResolvedValue([AGENDADO, MATCH]);
});

describe("Encontros — cards ricos", () => {
  it("mostra status, data/hora, local e botões", async () => {
    await renderScreen();
    expect(screen.getByText("Regis")).toBeTruthy();
    expect(screen.getByText("Encontro 1:1")).toBeTruthy(); // selo verde do encontro entre duas pessoas
    expect(screen.getByText("18/11/2026, 15:07")).toBeTruthy();
    expect(screen.getByText("Centro")).toBeTruthy();
    expect(screen.getByTestId("match-chat-sched-3")).toBeTruthy();
    expect(screen.getByTestId("match-google-sched-3")).toBeTruthy();
  });

  it("match sem data não mostra botão do Google Agenda", async () => {
    await renderScreen();
    expect(screen.queryByTestId("match-google-match-abc")).toBeNull();
    expect(screen.getByTestId("match-chat-match-abc")).toBeTruthy();
  });

  it("Abrir Chat navega para a conversa", async () => {
    const { nav } = await renderScreen();
    fireEvent.press(screen.getByTestId("match-chat-sched-3"));
    expect(nav.navigate).toHaveBeenCalledWith("Chat", { conversationId: 9, contact: { name: "Regis", avatar: AGENDADO.photo } });
  });

  it("Google Agenda abre o link", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockImplementation(() => {});
    await renderScreen();
    fireEvent.press(screen.getByTestId("match-google-sched-3"));
    expect(openURL).toHaveBeenCalledWith(AGENDADO.googleUrl);
    openURL.mockRestore();
  });

  it("estado vazio quando não há encontros", async () => {
    fetchMatches.mockResolvedValue([]);
    render(<Encontros navigation={{ navigate: jest.fn(), addListener: () => () => {} }} />);
    expect(await screen.findByTestId("encontros-empty")).toBeTruthy();
  });
});

describe("Encontros — 'Desistir' do encontro 1:1 desmarca só o encontro", () => {
  afterEach(() => jest.restoreAllMocks());

  it("confirma que o match continua, chama só o cancelamento (nunca o desfazer match) e tira só o card", async () => {
    cancelEncontro.mockResolvedValue({ success: true, tipo: "agendado", status: "cancelado" });
    const alerta = jest.spyOn(Alert, "alert");
    await renderScreen();

    fireEvent.press(screen.getByTestId("match-desistir-sched-3"));
    const [titulo, mensagem, botoes] = alerta.mock.calls.at(-1);
    expect(titulo).toBe("Desmarcar encontro");
    expect(mensagem).toBe("Deseja desmarcar este encontro? Vocês continuarão com o match e poderão conversar normalmente pelo chat.");
    expect(botoes.map((b) => b.text)).toEqual(["Voltar", "Desmarcar"]);

    await act(async () => { await botoes.find((b) => b.text === "Desmarcar").onPress(); });
    expect(cancelEncontro).toHaveBeenCalledTimes(1);
    expect(cancelEncontro).toHaveBeenCalledWith(AGENDADO);
    expect(unmatch).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId("match-sched-3")).toBeNull());
    // Os outros cards continuam (a lista só perdeu o encontro desmarcado).
    expect(screen.getByTestId("match-match-abc")).toBeTruthy();
    expect(alerta).toHaveBeenCalledTimes(1); // sem alerta de erro
  });

  it("'Voltar' não cancela nada", async () => {
    const alerta = jest.spyOn(Alert, "alert");
    await renderScreen();
    fireEvent.press(screen.getByTestId("match-desistir-sched-3"));
    const [, , botoes] = alerta.mock.calls.at(-1);
    expect(botoes[0]).toMatchObject({ text: "Voltar", style: "cancel" });
    expect(cancelEncontro).not.toHaveBeenCalled();
    expect(screen.getByTestId("match-sched-3")).toBeTruthy();
  });

  it("já desmarcado pelo outro lado (404): o card sai, a lista recarrega e avisa que o match continua", async () => {
    cancelEncontro.mockRejectedValue(Object.assign(new Error("404"), { response: { status: 404 } }));
    const alerta = jest.spyOn(Alert, "alert");
    await renderScreen();
    fetchMatches.mockResolvedValue([MATCH]);

    fireEvent.press(screen.getByTestId("match-desistir-sched-3"));
    const [, , botoes] = alerta.mock.calls.at(-1);
    await act(async () => { await botoes.find((b) => b.text === "Desmarcar").onPress(); });
    await waitFor(() => expect(screen.queryByTestId("match-sched-3")).toBeNull());
    expect(fetchMatches.mock.calls.length).toBeGreaterThanOrEqual(2); // recarregou a lista
    expect(alerta).toHaveBeenLastCalledWith("Encontro já cancelado", expect.stringMatching(/O match e a conversa continuam/));
    expect(unmatch).not.toHaveBeenCalled();
  });

  it("erro de rede: o card fica e o erro aparece", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    cancelEncontro.mockRejectedValue(new Error("Network Error"));
    const alerta = jest.spyOn(Alert, "alert");
    await renderScreen();
    fireEvent.press(screen.getByTestId("match-desistir-sched-3"));
    const [, , botoes] = alerta.mock.calls.at(-1);
    await act(async () => { await botoes.find((b) => b.text === "Desmarcar").onPress(); });
    expect(screen.getByTestId("match-sched-3")).toBeTruthy();
    expect(alerta).toHaveBeenLastCalledWith("Erro", "Não foi possível remover este encontro.");
  });
});

describe("Encontros — 1:1 x evento de comunidade", () => {
  beforeEach(() => {
    fetchMatches.mockResolvedValue([AGENDADO, COMUNIDADE]);
  });

  it("cada tipo tem seu selo, seu botão principal e o mesmo 'Desistir'", async () => {
    await renderScreen();
    const [selo1, selo2] = screen.getAllByTestId("encontro-selo");
    expect(selo1).toHaveTextContent(/Encontro 1:1/);
    expect(selo2).toHaveTextContent(/Comunidade/);
    expect(screen.getByTestId("match-chat-sched-3")).toHaveTextContent(/Abrir chat/);
    expect(screen.getByTestId("match-chat-comm-12")).toHaveTextContent(/Abrir grupo/);
    // Antes era "Cancelar presença" (longo) e espremia o botão roxo.
    expect(screen.getByTestId("match-desistir-comm-12")).toHaveTextContent(/^Desistir$/);
    expect(screen.queryByText("Cancelar presença")).toBeNull();
  });

  it("botões não encolhem nem quebram o texto em duas linhas", async () => {
    await renderScreen();
    for (const id of ["match-chat-comm-12", "match-google-comm-12", "match-desistir-comm-12"]) {
      const botao = screen.getByTestId(id);
      const estilo = StyleSheet.flatten(typeof botao.props.style === "function" ? botao.props.style({ pressed: false }) : botao.props.style);
      expect(estilo.flexShrink).toBe(0);
    }
    ["Abrir grupo", "Agenda", "Desistir"].forEach((texto) => {
      screen.getAllByText(texto).forEach((t) => expect(t.props.numberOfLines).toBe(1));
    });
  });

  it("o card da comunidade tem acento roxo; o 1:1 não", async () => {
    await renderScreen();
    const comunidade = StyleSheet.flatten(screen.getByTestId("match-comm-12").props.style);
    const umAUm = StyleSheet.flatten(screen.getByTestId("match-sched-3").props.style);
    expect(comunidade.borderLeftWidth).toBe(4);
    expect(comunidade.borderColor).toBeTruthy();
    expect(umAUm.borderLeftWidth).toBeUndefined();
  });

  it("'Abrir grupo' leva ao hub da comunidade", async () => {
    const { nav } = await renderScreen();
    fireEvent.press(screen.getByTestId("match-chat-comm-12"));
    expect(nav.navigate).toHaveBeenCalledWith("Community", { communityId: 7 });
  });

  it("'Desistir' no evento de comunidade cancela só a presença", async () => {
    cancelEncontro.mockResolvedValue({ success: true, tipo: "comunidade" });
    const alerta = jest.spyOn(Alert, "alert");
    await renderScreen();
    fireEvent.press(screen.getByTestId("match-desistir-comm-12"));
    const [titulo, mensagem, botoes] = alerta.mock.calls.at(-1);
    expect(titulo).toBe("Desistir do evento");
    expect(mensagem).toMatch(/O evento continua para os outros participantes/);
    await act(async () => { await botoes.find((b) => b.text === "Desistir").onPress(); });
    expect(cancelEncontro).toHaveBeenCalledWith(COMUNIDADE);
    await waitFor(() => expect(screen.queryByTestId("match-comm-12")).toBeNull());
    alerta.mockRestore();
  });
});

describe("Encontros — quem confirmou presença", () => {
  const eu = { id: "me", name: "Teste Tres", avatar: null, is_me: true };
  const regis = { id: "regis", name: "Regis", avatar: null, is_me: false };

  it("evento de comunidade: avatares e nomes; a lista 'Quem vai' mostra todos", async () => {
    fetchMatches.mockResolvedValue([{
      ...COMUNIDADE,
      confirmedCount: 3,
      confirmedUsers: [{ id: "a", name: "Ana" }, { id: "b", name: "Bia", relationship_label: "Casal" }, { id: "c", name: "Caio" }],
    }]);
    await renderScreen();
    const linha = screen.getByTestId("encontro-going-comm-12");
    expect(linha).toHaveTextContent(/Vão: Ana, Bia e Caio/);
    fireEvent.press(linha);
    const folha = await screen.findByTestId("who-is-going-sheet");
    expect(within(folha).getByText("Happy hour dos casais · 3 confirmados")).toBeTruthy();
    expect(within(folha).getByText("Bia")).toBeTruthy();
    expect(within(folha).getByText("Casal")).toBeTruthy();
  });

  it("1:1: 'Confirmado por você e X' ou 'Aguardando resposta de X', com os dois avatares", async () => {
    fetchMatches.mockResolvedValue([
      { ...AGENDADO, confirmation: "confirmed", participants: [{ ...eu, status: "confirmed" }, { ...regis, status: "confirmed" }] },
      { ...MATCH, confirmation: "waiting_them", participants: [{ ...eu, status: "confirmed" }, { id: "ana", name: "Ana", status: "pending" }] },
    ]);
    await renderScreen();
    expect(screen.getByTestId("encontro-confirmacao-sched-3")).toHaveTextContent(/Confirmado por você e Regis/);
    expect(screen.getByTestId("encontro-confirmacao-match-abc")).toHaveTextContent(/Aguardando resposta de Ana/);

    fireEvent.press(screen.getByTestId("encontro-confirmacao-match-abc"));
    const folha = await screen.findByTestId("who-is-going-sheet");
    expect(within(folha).getByText("Participantes")).toBeTruthy();
    expect(within(folha).getByText("Aguardando")).toBeTruthy();
  });

  it("frase1a1 cobre todos os estados", () => {
    const { frase1a1 } = jest.requireActual("../../src/services/match");
    const item = { participants: [eu, regis] };
    expect(frase1a1({ ...item, confirmation: "waiting_me" })).toBe("Regis confirmou · falta sua resposta");
    expect(frase1a1({ ...item, confirmation: "none" })).toBe("Ninguém confirmou ainda · combinem pelo chat");
    expect(frase1a1({ ...item })).toBeNull();
  });
});

describe("Encontros — só convites reais (match sozinho não vira encontro)", () => {
  const { normalizeEncontro } = jest.requireActual("../../src/services/match");
  const CONVITE = normalizeEncontro({
    id: "convite-12", tipo: "convite", titulo: "Jantar", matchName: "Bia", matchId: 4, otherUserId: "bia",
    data_encontro: "2026-12-05T22:00:00.000Z", local: "Recife Antigo", confirmation: "waiting_them",
    participants: [{ id: "me", name: "Eu", is_me: true, status: "confirmed" }, { id: "bia", name: "Bia", is_me: false, status: "pending" }],
  });

  it("subtítulo novo da tela", async () => {
    fetchMatches.mockResolvedValue([]);
    render(<Encontros navigation={{ navigate: jest.fn(), addListener: () => () => {} }} />);
    expect(await screen.findByText("Seus encontros e eventos confirmados")).toBeTruthy();
    expect(screen.queryByText("Matches e encontros marcados")).toBeNull();
    expect(screen.getByText(/Envie um convite de encontro pelo chat/)).toBeTruthy();
  });

  it("convite enviado: data proposta, selo e 'Cancelar convite' (o match continua)", async () => {
    fetchMatches.mockResolvedValue([CONVITE]);
    cancelEncontro.mockResolvedValue({ success: true, tipo: "convite" });
    await renderScreen();
    expect(CONVITE.status).toBe("Convite enviado");
    expect(CONVITE.dateTime).toBeTruthy();
    expect(screen.getByText("Convite enviado")).toBeTruthy();
    expect(screen.getByText(CONVITE.dateTime)).toBeTruthy();
    expect(screen.getByTestId("encontro-confirmacao-convite-12")).toHaveTextContent(/Aguardando resposta de Bia/);
    expect(screen.getByTestId("match-desistir-convite-12")).toHaveTextContent("Cancelar convite");

    const alerta = jest.spyOn(Alert, "alert");
    fireEvent.press(screen.getByTestId("match-desistir-convite-12"));
    const [titulo, texto, botoes] = alerta.mock.calls.at(-1);
    expect(titulo).toBe("Cancelar convite");
    expect(texto).toMatch(/O match e a conversa continuam/);
    await act(async () => { await botoes.find((b) => b.text === "Cancelar convite").onPress(); });
    expect(cancelEncontro).toHaveBeenCalledWith(CONVITE);
    alerta.mockRestore();
  });

  it("convite recebido vira 'Recusar'", async () => {
    fetchMatches.mockResolvedValue([{ ...CONVITE, confirmation: "waiting_me", status: "Convite recebido" }]);
    await renderScreen();
    expect(screen.getByText("Convite recebido")).toBeTruthy();
    expect(screen.getByTestId("match-desistir-convite-12")).toHaveTextContent("Recusar");
  });
});
