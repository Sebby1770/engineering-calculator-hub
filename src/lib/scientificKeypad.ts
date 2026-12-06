import { evaluate } from 'mathjs/number';

type AngleMode = 'deg' | 'rad';

export function appendKeypadEntry(display: string, key: string, afterResult: boolean): string {
  if (['+', '-', '×', '÷', ')'].includes(key)) return display + key;
  if (afterResult || display === '0') return key === '.' ? '0.' : key;
  return display + key;
}

export function formatKeypadResult(value: number): string {
  return String(Number(value.toPrecision(12)));
}

export function calculateKeypad(display: string, operation: string, angleMode: AngleMode): number {
  // The keypad supplies only arithmetic, constants, and previously formatted real numbers.
  const expression = display.replaceAll('×', '*').replaceAll('÷', '/').replaceAll('π', '(pi)').replaceAll('ℯ', '(e)');
  const value: unknown = evaluate(expression);
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Enter a finite real expression.');

  let result = value;
  const toRadians = angleMode === 'deg' ? Math.PI / 180 : 1;
  switch (operation) {
    case '=': break;
    case 'sin': result = Math.sin(value * toRadians); break;
    case 'cos': result = Math.cos(value * toRadians); break;
    case 'tan': {
      const quarterTurn = angleMode === 'deg' ? 90 : Math.PI / 2;
      const turns = Math.round(value / quarterTurn);
      // Compare in the original scale. Taking the remainder by π loses precision
      // at multi-turn poles. Nearby representable angles still have a finite tangent.
      if (Number.isSafeInteger(turns) && Math.abs(turns % 2) === 1 && value === turns * quarterTurn) {
        throw new Error('Tangent is undefined at this angle.');
      }
      result = Math.tan(value * toRadians);
      break;
    }
    case 'asin': result = Math.asin(value) / toRadians; break;
    case 'acos': result = Math.acos(value) / toRadians; break;
    case 'atan': result = Math.atan(value) / toRadians; break;
    case 'log': result = Math.log10(value); break;
    case 'ln': result = Math.log(value); break;
    case 'sqrt': result = Math.sqrt(value); break;
    case 'x2': result = value ** 2; break;
    case '1/x': result = 1 / value; break;
    case 'fact':
      if (!Number.isInteger(value) || value < 0 || value > 170) {
        throw new Error('Enter a whole number from 0 to 170 for factorial.');
      }
      result = 1;
      for (let n = 2; n <= value; n++) result *= n;
      break;
    default:
      throw new Error('Unknown keypad operation.');
  }

  if (!Number.isFinite(result)) throw new Error('The result is outside the real, finite range.');
  return result;
}
