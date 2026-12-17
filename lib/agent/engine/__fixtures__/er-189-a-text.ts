/** ER-189 PR A: get_theses folded into get_stocks; every sentence that named it names get_stocks. */
export const withEr189A = (text: string) => text.replaceAll("get_theses", "get_stocks");
