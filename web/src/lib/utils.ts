import { formatUnits, getAddress, parseUnits } from "viem";
import SEER_ENV from "./env";

export function shortenAddress(address: string): string {
  try {
    const formattedAddress = getAddress(address);
    return `${formattedAddress.substring(0, 6)}...${formattedAddress.substring(formattedAddress.length - 4)}`;
  } catch {
    throw new TypeError("Invalid input, address can't be parsed");
  }
}

// biome-ignore lint/suspicious/noExplicitAny:
export const isUndefined = (maybeObject: any): maybeObject is undefined | null => {
  return typeof maybeObject === "undefined" || maybeObject === null;
};

export function formatBigNumbers(amount: number): string {
  const quantifiers: [number, string][] = [
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "k"],
  ];

  for (const [denominator, letter] of quantifiers) {
    if (amount >= denominator) {
      return `${(amount / denominator).toFixed(2)}${letter}`;
    }
  }

  return amount.toFixed(2);
}

/**
 * Formats small numbers. E.g.: 0.0000001 will be formated as 0.0(6)1
 */
/* function formatNumberWithZeroCount(input: number, zerosCount = 2): string {
  let numberStr = input.toString();

  // If the number is in exponential notation, convert it to a full decimal representation
  if (numberStr.includes("e")) {
    const [base, exponent] = numberStr.split("e").map(Number);
    numberStr = (base * 10 ** exponent).toFixed(Math.abs(exponent));
  }

  const [integerPart, decimalPart] = numberStr.split(".");

  if (!decimalPart || decimalPart.length <= zerosCount) {
    return numberStr;
  }

  let leadingZeroCount = 0;
  for (const char of decimalPart) {
    if (char === "0") {
      leadingZeroCount++;
    } else {
      break;
    }
  }

  if (leadingZeroCount === 0) {
    return numberStr;
  }

  const significantDecimalPart = decimalPart.slice(leadingZeroCount, leadingZeroCount + zerosCount);
  return `${integerPart}.${decimalPart.slice(0, 1)}(${leadingZeroCount})${significantDecimalPart}`;
} */

/** Units of a typed amount. Text a number field accepts but viem does not, such as "1e-7", counts as zero. */
export function parseAmount(amount: string, decimals: number): bigint {
  try {
    return parseUnits(amount || "0", decimals);
  } catch {
    return 0n;
  }
}

/**
 * A computed amount short enough for its field: 4 decimals, 2 from 10,000 up, 4 significant digits below 1.
 * What is received rounds down and what is paid rounds up, so neither looks better than it is.
 */
export function roundAmount(amount: string, direction: "up" | "down"): string {
  const number = Number(amount);
  if (!number) return amount;
  const decimals = number >= 10_000 ? 2 : number >= 1 ? 4 : 3 - Math.floor(Math.log10(number));
  const PRECISION = 36;
  // Small numbers print as "1e-7", which has no digits to cut
  const units = parseAmount(amount.includes("e") ? number.toFixed(decimals + 6) : amount, PRECISION);
  const step = 10n ** BigInt(PRECISION - decimals);
  const steps = direction === "up" ? (units + step - 1n) / step : units / step;
  return formatUnits(steps * step, PRECISION);
}

export function displayBalance(amount: bigint, decimals: number, formatAmount = false) {
  const number = Number(formatUnits(amount, decimals));

  return displayNumber(number, 2, formatAmount);
}

export function displayNumber(number: number, decimals = 2, formatAmount = false) {
  if (!number) {
    return "0";
  }
  if (number <= 0.001) {
    return "<0.001";
  }

  if (formatAmount) {
    return formatBigNumbers(number);
  }

  if (number % 1 === 0) {
    return String(number);
  }

  return number.toFixed(number < 0.1 ? 4 : decimals);
}

export function bigIntMax(...args: bigint[]): bigint {
  if (!args.length) return 0n;
  return args.reduce((m, e) => (e > m ? e : m));
}

export function isTwoStringsEqual(str1: string | undefined | null, str2: string | undefined | null) {
  return !!str1?.trim() && str2?.trim()?.toLocaleLowerCase() === str1?.trim()?.toLocaleLowerCase();
}

/**
 * True when a portfolio row came from a wallet other than the profile being viewed — i.e. a
 * TradeExecutor the account owns holds it, not the account itself.
 */
export function isExecutorRow(sourceWallet: string | undefined, account: string | undefined): boolean {
  return !!sourceWallet && !!account && !isTwoStringsEqual(sourceWallet, account);
}

export function parseFraction(floatString: string) {
  // Convert the string to a number
  const num = Number(floatString);

  // If it's not a valid number, return null
  if (Number.isNaN(num)) return null;

  // Split the string by decimal point
  const [intPart, decPart] = floatString.split(".");

  // If there's no decimal part, return [number, 1]
  if (!decPart) return [num, 1];

  // Calculate numerator and denominator
  const numerator = Number.parseInt(intPart + decPart);
  const denominator = 10 ** decPart.length;

  // Simplify the fraction
  const gcd = findGCD(numerator, denominator);

  return [numerator / gcd, denominator / gcd];
}

// Helper function to find the Greatest Common Divisor
function findGCD(a: number, b: number): number {
  return b === 0 ? a : findGCD(b, a % b);
}

export function isAccessTokenExpired(accessToken: string) {
  if (!accessToken) {
    return true;
  }
  try {
    const [, payload] = accessToken.split(".");
    const decodedPayload = JSON.parse(atob(payload));
    const expirationTime = decodedPayload.exp * 1000; // Convert to milliseconds
    return Date.now() > expirationTime;
  } catch (e) {
    return true;
  }
}

export async function fetchAuth(
  accessToken: string,
  url: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: Record<string, string | string[] | number | undefined | null>,
) {
  const response = await fetch(url, {
    method: method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: method === "GET" ? undefined : body !== undefined ? JSON.stringify(body) : undefined,
  });

  const json = response.status === 204 ? undefined : await response.json();

  if (!response.ok) {
    throw new Error(json?.error || `Failed to fetch: ${response.statusText}`);
  }

  return json;
}

export function getAppUrl() {
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.host}`;
  }
  return SEER_ENV.VITE_WEBSITE_URL || "https://app.seer.pm";
}

export function stripDiacritics(str: string) {
  return str
    .normalize("NFD") // Decompose characters into base + diacritical marks
    .replace(/[^A-Za-z0-9\s!]/g, "")
    .normalize("NFC");
}

export function isTextInString(text: string, string: string) {
  return stripDiacritics(string).toLowerCase().includes(stripDiacritics(text).toLowerCase());
}

interface HeaderConfig {
  key: string;
  title: string;
}

interface CsvData {
  [key: string]: string | number | boolean | null;
}

export function downloadCsv(headers: HeaderConfig[], data: CsvData[], filename = "download.csv"): void {
  // Create CSV header row with display titles
  const headerRow = headers
    .map((header) => {
      const stringValue = header.title;
      // Escape quotes and wrap in quotes if the value contains comma or quotes
      if (stringValue.includes(",") || stringValue.includes('"')) {
        return `"${stringValue.replace(/"/g, '""')}"`;
      }
      return stringValue;
    })
    .join(",");

  // Create CSV data rows using header keys
  const rows = data.map((row) => {
    return headers
      .map((header) => {
        const value = row[header.key];

        // Handle different types of values
        if (value === null || value === undefined) {
          return "";
        }

        // Escape quotes and wrap in quotes if the value contains comma or quotes
        const stringValue = String(value);
        if (stringValue.includes(",") || stringValue.includes('"')) {
          return `"${stringValue.replace(/"/g, '""')}"`;
        }

        return stringValue;
      })
      .join(",");
  });

  // Combine headers and rows
  const csvContent = [headerRow, ...rows].join("\n");

  // Create blob and download link
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");

  // Create download URL
  const url = URL.createObjectURL(blob);
  link.setAttribute("href", url);
  link.setAttribute("download", filename);

  // Append link to body, click it, and remove it
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Clean up URL
  URL.revokeObjectURL(url);
}
