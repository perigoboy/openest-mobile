// getUserAvatar: a foto de perfil vem com nomes diferentes conforme a rota
// (login, perfil, membro, match); a ordem e a resolução de URL ficam aqui.
import { getUserAvatar } from "../../src/utils/avatar";

jest.mock("../../src/config/apiUrl", () => ({ getApiUrl: () => "http://192.168.1.7:3000" }));

const CLOUD = "https://res.cloudinary.com/x/image/upload/regis.jpg";

describe("getUserAvatar", () => {
  it("segue a ordem avatar → avatar_url → photo_url/photoUrl → photos[0] → foto_url", () => {
    expect(getUserAvatar({ avatar: CLOUD, foto_url: "https://outra/x.jpg" })).toBe(CLOUD);
    expect(getUserAvatar({ avatar_url: CLOUD })).toBe(CLOUD);
    expect(getUserAvatar({ photo_url: CLOUD })).toBe(CLOUD);
    expect(getUserAvatar({ photoUrl: CLOUD })).toBe(CLOUD);
    expect(getUserAvatar({ photos: [CLOUD, "https://b/2.jpg"], foto_url: "https://c/3.jpg" })).toBe(CLOUD);
    expect(getUserAvatar({ photos: [{ url: CLOUD }] })).toBe(CLOUD);
    expect(getUserAvatar({ photos: [], foto_url: CLOUD })).toBe(CLOUD);
  });

  it("Cloudinary passa sem alteração; /uploads e localhost viram o endereço da API", () => {
    expect(getUserAvatar({ foto_url: CLOUD })).toBe(CLOUD);
    expect(getUserAvatar({ foto_url: "/uploads/a.jpg" })).toBe("http://192.168.1.7:3000/uploads/a.jpg");
    expect(getUserAvatar({ foto_url: "http://localhost:3000/uploads/a.jpg" })).toBe("http://192.168.1.7:3000/uploads/a.jpg");
  });

  it("sem foto válida (vazio, ui-avatars, sessão do login antigo) → null (iniciais)", () => {
    expect(getUserAvatar({ id: 1, name: "Regis Lindão", email: "r@x.com" })).toBeNull();
    expect(getUserAvatar({ avatar: "", photos: [null], foto_url: "https://ui-avatars.com/api/?name=RL" })).toBeNull();
    expect(getUserAvatar(null)).toBeNull();
  });
});
