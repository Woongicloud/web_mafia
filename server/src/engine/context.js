/** 모드 함수에 넘기는 ctx. 테스트에서 now/random 을 고정할 수 있게 주입식으로 둔다. */
export function createContext({ now = Date.now(), random = Math.random } = {}) {
  return {
    now,
    random,
    shuffle(arr) {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    },
  };
}
