// Column types as the languages name them, and as a reader would.
export const isNumber = (type = "") => /^(u?int\d*|float\d*|double|numeric|integer|u?(big|small|tiny|huge)int|decimal|real)\b/i.test(type);
export const isText = (type = "") => /^(varchar|str|object|character|factor|category|text|enum|char)/i.test(type);
/** What a column holds, in a word: int64, BIGINT and integer are all just numbers to the reader. The exact type is on hover. */
export const kindOf = (type = "") => isNumber(type) ? "number" : isText(type) ? "text" : /^(date|timestamp|posix)/i.test(type) ? (/time|posix/i.test(type) ? "date and time" : "date") : /^bool|^logical/i.test(type) ? "yes or no" : type;
