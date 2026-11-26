// Contador de curtidas recebidas, sempre atualizado: busca ao montar e segue
// o valor que o socket (`new_like_received`) e a tela "Quem curtiu você"
// publicam em services/likes.
import { useEffect, useState } from "react";
import { getLikesCount, refreshLikesCount, subscribeLikesCount } from "../services/likes";

export default function useLikesCount({ refresh = true } = {}) {
  const [count, setCount] = useState(getLikesCount);
  useEffect(() => {
    const off = subscribeLikesCount(setCount);
    if (refresh) refreshLikesCount();
    return off;
  }, [refresh]);
  return count;
}
