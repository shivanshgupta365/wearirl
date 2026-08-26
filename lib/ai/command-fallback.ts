import type { AgentTurnRequest, AgentTurnResult, SearchTarget } from '@/lib/contracts/agent';
import type { IntentSignal, SupportedLocale } from '@/lib/contracts/intent';
import type { SlotId } from '@/lib/look/slots';

const BRAND_ALIASES: Array<[string, RegExp]> = [
  ['Zara', /\bzara\b|ज़ारा|ಜಾರಾ/i],
  ['Nike', /\bnike\b|नाइकी|ನೈಕಿ/i],
  ['Lifestyle', /\blifestyle\b|लाइफस्टाइल|ಲೈಫ್\s*ಸ್ಟೈಲ್/i],
  ['H&M', /\bh\s*&\s*m\b|एच\s*&\s*एम/i],
  ['Adidas', /\badidas\b|एडिडास|ಅಡಿಡಾಸ್/i],
];

const SLOT_WORDS: Array<[SlotId, RegExp]> = [
  ['eyes', /glass|eyewear|spectacle|sunglass|चश्म|ಕನ್ನಡಕ/i],
  ['head', /hat|cap|beanie|headwear|टोपी|कैप|ಟೋಪಿ|ಕ್ಯಾಪ್/i],
  ['torso', /top|shirt|jacket|dress|coat|hoodie|blazer|शर्ट|जैकेट|कपड़|ಶರ್ಟ್|ಜಾಕೆಟ್|ಬಟ್ಟೆ/i],
  ['hands', /nail|manicure|नाखून|नेल|ಉಗುರು|ನೇಲ್/i],
];

const localeReply = (locale: SupportedLocale, kind: 'search' | 'next' | 'previous' | 'added' | 'clear' | 'mirror' | 'capture' | 'share' | 'help', value = '') => {
  const messages = {
    'en-IN': {
      search: `Opening ${value} search.`, next: 'Showing the next item.', previous: 'Showing the previous item.', added: `Adding ${value} to your look.`, clear: `Clearing ${value}.`, mirror: 'Opening the motion mirror.', capture: 'Capturing your look.', share: 'Preparing your share link.', help: 'Tell me what to search, add, change, capture, or share.',
    },
    'hi-IN': {
      search: `${value} की खोज खोल रहा हूँ।`, next: 'अगला आइटम दिखा रहा हूँ।', previous: 'पिछला आइटम दिखा रहा हूँ।', added: `${value} आपके लुक में जोड़ रहा हूँ।`, clear: `${value} हटा रहा हूँ।`, mirror: 'मोशन मिरर खोल रहा हूँ।', capture: 'आपका लुक कैप्चर कर रहा हूँ।', share: 'शेयर लिंक तैयार कर रहा हूँ।', help: 'बताइए क्या खोजना, पहनना, बदलना, कैप्चर या शेयर करना है।',
    },
    'kn-IN': {
      search: `${value} ಹುಡುಕಾಟವನ್ನು ತೆರೆಯುತ್ತಿದ್ದೇನೆ.`, next: 'ಮುಂದಿನ ಐಟಂ ತೋರಿಸುತ್ತಿದ್ದೇನೆ.', previous: 'ಹಿಂದಿನ ಐಟಂ ತೋರಿಸುತ್ತಿದ್ದೇನೆ.', added: `${value} ಅನ್ನು ನಿಮ್ಮ ಲುಕ್‌ಗೆ ಸೇರಿಸುತ್ತಿದ್ದೇನೆ.`, clear: `${value} ತೆರವುಗೊಳಿಸುತ್ತಿದ್ದೇನೆ.`, mirror: 'ಮೋಷನ್ ಮಿರರ್ ತೆರೆಯುತ್ತಿದ್ದೇನೆ.', capture: 'ನಿಮ್ಮ ಲುಕ್ ಸೆರೆಹಿಡಿಯುತ್ತಿದ್ದೇನೆ.', share: 'ಹಂಚಿಕೆ ಲಿಂಕ್ ಸಿದ್ಧಪಡಿಸುತ್ತಿದ್ದೇನೆ.', help: 'ಏನು ಹುಡುಕಬೇಕು, ಸೇರಿಸಬೇಕು, ಬದಲಿಸಬೇಕು, ಸೆರೆಹಿಡಿಯಬೇಕು ಅಥವಾ ಹಂಚಬೇಕು ಎಂದು ಹೇಳಿ.',
    },
  } as const;
  return messages[locale][kind];
};

function findSlot(text: string, focused: SlotId | null): SlotId {
  return SLOT_WORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? focused ?? 'torso';
}

function searchTarget(text: string): SearchTarget {
  if (/pinterest/i.test(text)) return 'pinterest';
  if (/\bzara\b/i.test(text)) return 'zara';
  if (/\bnike\b/i.test(text)) return 'nike';
  if (/\blifestyle\b/i.test(text)) return 'lifestyle';
  if (/google/i.test(text)) return 'google';
  return 'web';
}

function brandSignals(text: string, action: IntentSignal['action']): IntentSignal[] {
  return BRAND_ALIASES.filter(([, pattern]) => pattern.test(text)).map(([brand]) => ({
    brand,
    action,
    confidence: 0.98,
  }));
}

export function heuristicAgentTurn(request: AgentTurnRequest): AgentTurnResult {
  const text = request.utterance.trim();
  const locale = request.locale;
  const slot = findSlot(text, request.lookState.focusedSlot);
  const speak = request.source === 'voice';

  if (/\b(open|start).*(mirror)|\bmirror\b|मिरर|आईना|ಕನ್ನಡಿ/i.test(text)) {
    return { actions: [{ type: 'open_mirror' }], intentSignals: brandSignals(text, 'mention'), reply: { text: localeReply(locale, 'mirror'), locale, speak } };
  }

  if (/\b(next|forward)\b|अगला|आगे|ಮುಂದಿನ|ಮುಂದೆ/i.test(text)) {
    return { actions: [{ type: 'mutate_look', mutation: { op: 'cycle_slot', slot, direction: 'next' } }], intentSignals: [], reply: { text: localeReply(locale, 'next'), locale, speak } };
  }

  if (/\b(previous|back|last)\b|पिछला|पीछे|ಹಿಂದಿನ|ಹಿಂದೆ/i.test(text)) {
    return { actions: [{ type: 'mutate_look', mutation: { op: 'cycle_slot', slot, direction: 'previous' } }], intentSignals: [], reply: { text: localeReply(locale, 'previous'), locale, speak } };
  }

  if (/\b(search|find|show me|look for|browse)\b|खोज|ढूँढ|दिखाओ|ಹುಡುಕ|ತೋರಿಸ/i.test(text)) {
    const target = searchTarget(text);
    return {
      actions: [{ type: 'open_search', target, query: text }],
      intentSignals: brandSignals(text, 'search'),
      reply: { text: localeReply(locale, 'search', target === 'web' ? 'web' : target), locale, speak },
    };
  }

  if (/\b(remove|clear|delete|take off)\b|हटा|निकाल|ತೆಗೆ|ತೆರವು/i.test(text)) {
    return { actions: [{ type: 'mutate_look', mutation: { op: 'clear_slot', slot } }], intentSignals: [], reply: { text: localeReply(locale, 'clear', slot), locale, speak } };
  }

  if (/\b(capture|photo|snapshot)\b|फोटो|तस्वीर|ಸೆರೆ|ಫೋಟೋ/i.test(text)) {
    return { actions: [{ type: 'capture' }], intentSignals: brandSignals(text, 'save'), reply: { text: localeReply(locale, 'capture'), locale, speak } };
  }

  if (/\bshare\b|शेयर|ಹಂಚ/i.test(text)) {
    return { actions: [{ type: 'share' }], intentSignals: brandSignals(text, 'share'), reply: { text: localeReply(locale, 'share'), locale, speak } };
  }

  const target = request.catalog.find((item) => {
    const words = item.title.toLowerCase().split(/\s+/).filter((word) => word.length > 3);
    return words.some((word) => text.toLowerCase().includes(word));
  });
  if (target?.slot) {
    return {
      actions: [{ type: 'mutate_look', mutation: { op: 'stack_item', slot: target.slot, itemId: target.itemId } }],
      intentSignals: [{ brand: target.source?.brand ?? target.source?.merchant ?? 'WearIRL demo', action: 'stack', confidence: target.source ? 0.98 : 0.7, productId: target.itemId, category: target.category, sourceDomain: target.source?.sourceDomain }],
      reply: { text: localeReply(locale, 'added', target.title), locale, speak },
    };
  }

  return { actions: [{ type: 'no_op', reason: 'No safe supported action matched.' }], intentSignals: brandSignals(text, 'mention'), reply: { text: localeReply(locale, 'help'), locale, speak } };
}
