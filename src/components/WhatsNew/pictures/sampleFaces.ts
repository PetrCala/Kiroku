/**
 * Faces for the made-up people in the pictures: small landscapes, drawn here so
 * that no photo of anybody is needed. The same in both themes, as a photo is.
 *
 * A profile's photo is an address, so each one is written out as a data address,
 * which `ProfileImage` shows like any other without asking the network. Base64,
 * because that's the only kind `expo-image` reads on Android.
 */
function drawFace(from: string, to: string, shapes: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><defs><linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="160" height="160" fill="url(#sky)"/>${shapes}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const SAMPLE_FACES = {
  hills: drawFace(
    '#1F8A70',
    '#BEDB39',
    '<path d="M0 120L48 60L84 104L112 76L160 128V160H0Z" fill="#FFFFFF" fill-opacity="0.85"/>',
  ),
  sunset: drawFace(
    '#FF8A5B',
    '#D7263D',
    '<circle cx="80" cy="92" r="34" fill="#FFE8A3"/><rect y="98" width="160" height="62" fill="#5B1A3A" fill-opacity="0.8"/>',
  ),
  waves: drawFace(
    '#17BEBB',
    '#0E4C92',
    '<path d="M0 90Q40 66 80 90T160 90V160H0Z" fill="#FFFFFF" fill-opacity="0.8"/><path d="M0 120Q40 96 80 120T160 120V160H0Z" fill="#0B3866"/>',
  ),
};

export default SAMPLE_FACES;
