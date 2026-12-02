// "É um Match!": a foto do Cloudinary do usuário logado (getUserAvatar) e a
// da pessoa do match preenchem os círculos; iniciais só sem URL ou se a foto
// falhar; tag ★ Super Match quando o match veio de um Super Match.
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react-native";
import MatchCelebrationModal from "../../src/components/MatchCelebrationModal";

const FOTO_REGIS = "https://res.cloudinary.com/x/image/upload/regis.jpg";
const FOTO_BIA = "https://res.cloudinary.com/x/image/upload/bia.jpg";
let mockUser = { id: 7, name: "Regis Lindão", photos: [FOTO_REGIS], foto_url: FOTO_REGIS, avatar: FOTO_REGIS };

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return { Ionicons: (p) => React.createElement(Text, p, p.name) };
});
jest.mock("../../src/contexts/AuthContext", () => ({ useAuth: () => ({ user: mockUser }) }));

describe("MatchCelebrationModal — fotos e Super Match", () => {
  it("usa a foto do Cloudinary do usuário logado (getUserAvatar) e a da pessoa do match", () => {
    render(<MatchCelebrationModal visible other={{ name: "Bia", avatar: FOTO_BIA }} onClose={jest.fn()} />);
    const eu = within(screen.getByTestId("match-celebration-me")).getByTestId("avatar-image");
    const outra = within(screen.getByTestId("match-celebration-other")).getByTestId("avatar-image");
    expect(eu.props.source).toEqual({ uri: FOTO_REGIS });
    expect(eu.props.resizeMode).toBe("cover");
    expect(outra.props.source).toEqual({ uri: FOTO_BIA });
    expect(screen.queryByText("RL")).toBeNull();
  });

  it("sessão só com photos (sem avatar/foto_url) também mostra a foto", () => {
    mockUser = { id: 7, name: "Regis Lindão", photos: [{ url: FOTO_REGIS }] };
    render(<MatchCelebrationModal visible other={{ name: "Bia" }} onClose={jest.fn()} />);
    expect(within(screen.getByTestId("match-celebration-me")).getByTestId("avatar-image").props.source).toEqual({ uri: FOTO_REGIS });
  });

  it("iniciais só sem nenhuma URL ou quando a foto falha (onError)", () => {
    mockUser = { id: 7, name: "Regis Lindão", photos: [FOTO_REGIS] };
    render(<MatchCelebrationModal visible other={{ name: "Teste Quatro" }} onClose={jest.fn()} />);
    // A pessoa do match não tem foto → iniciais.
    expect(within(screen.getByTestId("match-celebration-other")).getByText("TQ")).toBeTruthy();
    // A foto do Regis falha ao carregar → volta para "RL".
    fireEvent(within(screen.getByTestId("match-celebration-me")).getByTestId("avatar-image"), "error");
    expect(within(screen.getByTestId("match-celebration-me")).getByText("RL")).toBeTruthy();
  });

  it("isSuperMatch mostra a tag ★ Super Match acima do título", () => {
    render(<MatchCelebrationModal visible isSuperMatch other={{ name: "Bia" }} onClose={jest.fn()} />);
    expect(screen.getByTestId("match-celebration-super")).toHaveTextContent(/Super Match/);
    expect(screen.getByText("É um Match!")).toBeTruthy();
  });

  it("match comum não mostra a tag", () => {
    render(<MatchCelebrationModal visible other={{ name: "Bia" }} onClose={jest.fn()} />);
    expect(screen.queryByTestId("match-celebration-super")).toBeNull();
  });
});
