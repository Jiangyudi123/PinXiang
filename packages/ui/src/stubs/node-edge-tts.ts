// Browser stub for node-edge-tts
// TTS is only available server-side
export const communicate = () => {
  throw new Error('node-edge-tts is not available in the browser');
};

export default {
  communicate,
};
