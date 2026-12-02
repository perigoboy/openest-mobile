import api from "../../src/services/api";
import { isAlreadyProcessedError, likeProfile, likeProfileWithMatch } from "../../src/services/interactions";

jest.mock("../../src/services/api", () => ({
  post: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe("interactions", () => {
  it("posts a like and returns the confirmed match result", async () => {
    api.post.mockResolvedValueOnce({ data: { match: true } });

    await expect(likeProfile("user/42")).resolves.toBe(true);
    expect(api.post).toHaveBeenCalledWith("/api/curtir/user%2F42");
  });

  it("returns false when the API confirms there is no match", async () => {
    api.post.mockResolvedValueOnce({ data: { match: false } });

    await expect(likeProfile(42)).resolves.toBe(false);
  });

  it("rejects malformed responses and missing profile IDs", async () => {
    api.post.mockResolvedValueOnce({ data: { message: "ok" } });

    await expect(likeProfile(42)).rejects.toThrow("não contém o resultado do match");
    await expect(likeProfile(null)).rejects.toThrow("sem identificador");
    expect(api.post).toHaveBeenCalledTimes(1);
  });
});

describe("isAlreadyProcessedError", () => {
  const erro = (status, data) => ({ response: { status, data } });

  it("reconhece o 400 de curtida repetida", () => {
    expect(isAlreadyProcessedError(erro(400, { message: "Você já curtiu este perfil." }))).toBe(true);
    expect(isAlreadyProcessedError(erro(409, { error: "Perfil já passou" }))).toBe(true);
  });

  it("não engole outros erros", () => {
    expect(isAlreadyProcessedError(erro(400, { message: "Você não pode curtir a si mesmo." }))).toBe(false);
    expect(isAlreadyProcessedError(erro(500, { message: "Você já curtiu este perfil." }))).toBe(false);
    expect(isAlreadyProcessedError(new Error("Network Error"))).toBe(false);
    expect(isAlreadyProcessedError(undefined)).toBe(false);
  });
});

describe("likeProfileWithMatch", () => {
  it("devolve a conversa criada pelo match (abre o chat direto do 'É um Match!')", async () => {
    api.post.mockResolvedValueOnce({ data: { match: true, conversationId: 42 } });
    await expect(likeProfileWithMatch("u1")).resolves.toEqual({ match: true, conversationId: 42 });
    api.post.mockResolvedValueOnce({ data: { match: false, conversationId: null } });
    await expect(likeProfileWithMatch("u2")).resolves.toEqual({ match: false, conversationId: null });
    // likeProfile continua devolvendo só true/false.
    api.post.mockResolvedValueOnce({ data: { match: true, conversationId: 7 } });
    await expect(likeProfile("u3")).resolves.toBe(true);
  });
});
