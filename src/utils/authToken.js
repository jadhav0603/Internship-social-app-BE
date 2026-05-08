const stripWrappingQuotes = (value = "") => {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }

  return value;
};

export const normalizeFirebaseToken = (value = "") => {
  if (typeof value !== "string") {
    return "";
  }

  return stripWrappingQuotes(value.trim()).replace(/\s+/g, "");
};

export const extractFirebaseToken = (authorizationHeader = "") => {
  if (typeof authorizationHeader !== "string") {
    return "";
  }

  const trimmedHeader = authorizationHeader.trim();

  if (!trimmedHeader) {
    return "";
  }

  const bearerMatch = trimmedHeader.match(/^Bearer\s+(.+)$/i);

  if (bearerMatch?.[1]) {
    return normalizeFirebaseToken(bearerMatch[1]);
  }

  // Allow direct token pasting in Postman without the Bearer prefix.
  return normalizeFirebaseToken(trimmedHeader);
};
