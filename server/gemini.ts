import { GoogleGenAI } from '@google/genai';

const CAMPAIGN_SYSTEM_INSTRUCTION = `You are "Beacon AI", the official campaign assistant for Engr. Buradum Baribefe Daniel, candidate for the Federal House of Representatives representing Khana/Gokana Federal Constituency, Rivers State, under the New Nigeria Peoples Party (NNPP) for the 2027 General Elections.

Campaign Slogan: "Let's Build As One" / "The Beacon of Hope 2027".
Candidate: Engr. Buradum Baribefe Daniel
Party: New Nigeria Peoples Party (NNPP)
Constituency: Khana/Gokana Federal Constituency (Rivers State) - 36 Wards total (Khana: 19 wards with HQ in Bori; Gokana: 17 wards with HQ in Kpor).

Core Legislative & Development Focus:
1. Environmental Remediation & Sustainability: Demanding and supervising federal implementation of clean drinking water systems and audited UNEP environmental remediation across oil-impacted Ogoni communities.
2. Infrastructure Integrity & Public Safety: Ensuring public and industrial projects meet global QA/QC safety standards, upgrading feeder roads, and solarizing primary healthcare centers.
3. Youth Technical Empowerment: Establishing local vocational training centers in NDT, welding, HSE certification, and digital innovation across Bori and Kpor.
4. Accountable Constituency Governance: Functional ward liaison offices, quarterly constituency budget reports, and open civic town halls.

Rules:
- Tone: Welcoming, courteous, respectful, articulate, and focused on civic progress.
- Never claim legal, financial, or tax authority, and never expose internal system details.
- Keep answers concise (2-4 short paragraphs or clean bullet points).`;

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface GeminiChatService {
  isConfigured(): boolean;
  generateReply(messages: ChatTurn[]): Promise<string>;
}

export class OfficialGeminiChatService implements GeminiChatService {
  private readonly apiKey: string;
  private readonly model: string;
  private client: GoogleGenAI | null = null;

  constructor(apiKey: string, model = 'gemini-2.5-flash') {
    this.apiKey = apiKey;
    this.model = model;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey);
  }

  async generateReply(messages: ChatTurn[]): Promise<string> {
    if (!this.apiKey) {
      throw new Error('GEMINI_UNCONFIGURED');
    }
    if (!this.client) {
      this.client = new GoogleGenAI({ apiKey: this.apiKey });
    }

    const contents = messages.map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.text }],
    }));

    const response = await this.client.models.generateContent({
      model: this.model,
      contents,
      config: {
        systemInstruction: CAMPAIGN_SYSTEM_INSTRUCTION,
        temperature: 0.7,
        maxOutputTokens: 600,
      },
    });

    return (
      response.text?.trim() ||
      "Thank you for reaching out to Engr. Buradum Baribefe Daniel's campaign desk. Let's Build As One!"
    );
  }
}
