import { GoogleGenAI } from '@google/genai';
import { classifyFallback, getFallbackImage } from './rss';
import {
  CategoryTag,
  CountryTag,
  NewsItem,
  RawRssItem,
  UrgencyLevel,
} from './types';

interface GeminiClassifiedEntry {
  id: string;
  relevant: boolean;
  country: CountryTag;
  category: CategoryTag;
  urgency: UrgencyLevel;
  counselorBrief: string;
  actionNote?: string;
}

const VALID_COUNTRIES = new Set<CountryTag>([
  'Australia',
  'UK',
  'Canada',
  'USA',
  'Germany',
  'Finland',
  'Hungary',
  'Malta',
  'Cyprus',
  'Japan',
  'South Korea',
  'New Zealand',
  'Global',
]);

const VALID_CATEGORIES = new Set<CategoryTag>([
  'Visa & Immigration',
  'Admissions & Intakes',
  'Tests & Scores',
  'Scholarships',
  'Policy & Market',
]);

const VALID_URGENCY = new Set<UrgencyLevel>(['Breaking', 'High', 'Normal']);

export async function enrichWithGemini(
  rawItems: RawRssItem[]
): Promise<{ items: NewsItem[]; aiEnabled: boolean; aiEnrichedCount: number }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || rawItems.length === 0) {
    return {
      items: rawItems.map(classifyFallback),
      aiEnabled: Boolean(apiKey),
      aiEnrichedCount: 0,
    };
  }

  const batch = rawItems.slice(0, 18);
  const rest = rawItems.slice(18).map(classifyFallback);

  try {
    const ai = new GoogleGenAI({ apiKey });

    const payload = batch.map((item) => ({
      id: item.id,
      source: item.sourceName,
      title: item.title,
      summary: item.rawSummary.slice(0, 280),
    }));

    const prompt = `You are an expert B2B Higher Education & Immigration Intelligence Analyst for study-abroad consultancies.
Analyze these RSS news items and return a JSON array of objects.

For each item:
- "id": exact id from input
- "relevant": boolean (true for real news about IELTS, PTE, Duolingo/DET, visas, immigration, university admissions, intakes, fees, or scholarships in Australia, UK, Canada, USA, Germany, Finland, Hungary, Malta, Cyprus, Japan, South Korea, New Zealand, or Global; false for AI/cloud product blogs, generic English study tips, practice-quiz spam, sports, or unrelated domestic politics)
- "country": one of ["Australia", "UK", "Canada", "USA", "Germany", "Finland", "Hungary", "Malta", "Cyprus", "Japan", "South Korea", "New Zealand", "Global"]
- "category": one of ["Visa & Immigration", "Admissions & Intakes", "Tests & Scores", "Scholarships", "Policy & Market"]
- "urgency": one of ["Breaking", "High", "Normal"] ("Breaking" only for immediate visa caps/bans/major fee hikes/rule changes; "High" for official policy/deadline/test changes; "Normal" for general news)
- "counselorBrief": 1 to 2 crisp, factual sentences written for an education counselor (max 200 chars). Explain what changed and why it matters operationally.
- "actionNote": short 3-6 word operational takeaway for counselors (e.g., "Check Feb intake deadlines", "Update client visa checklist", "Brief UK applicants").

Input items:
${JSON.stringify(payload)}`;

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Gemini timeout')), 3500)
    );

    const response = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2,
        },
      }),
      timeoutPromise,
    ]);

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Empty Gemini response');
    }

    const parsed = JSON.parse(text) as GeminiClassifiedEntry[];
    const byId = new Map<string, GeminiClassifiedEntry>();
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (entry && typeof entry.id === 'string') {
          byId.set(entry.id, entry);
        }
      }
    }

    let enrichedCount = 0;
    const enrichedBatch: NewsItem[] = [];

    for (const raw of batch) {
      const aiData = byId.get(raw.id);
      if (!aiData) {
        enrichedBatch.push(classifyFallback(raw));
        continue;
      }

      if (aiData.relevant === false) {
        continue;
      }

      enrichedCount++;
      const fallback = classifyFallback(raw);
      const resolvedCountry = VALID_COUNTRIES.has(aiData.country)
        ? aiData.country
        : fallback.country;
      enrichedBatch.push({
        ...fallback,
        country: resolvedCountry,
        imageUrl: raw.imageUrl || getFallbackImage(resolvedCountry, raw.id),
        category: VALID_CATEGORIES.has(aiData.category)
          ? aiData.category
          : fallback.category,
        urgency: VALID_URGENCY.has(aiData.urgency)
          ? aiData.urgency
          : fallback.urgency,
        counselorBrief:
          aiData.counselorBrief?.trim() || fallback.counselorBrief,
        actionNote: aiData.actionNote?.trim() || undefined,
        aiEnriched: true,
      });
    }

    return {
      items: [...enrichedBatch, ...rest],
      aiEnabled: true,
      aiEnrichedCount: enrichedCount,
    };
  } catch (err) {
    console.error('Gemini enrichment fallback triggered:', err);
    return {
      items: rawItems.map(classifyFallback),
      aiEnabled: true,
      aiEnrichedCount: 0,
    };
  }
}
