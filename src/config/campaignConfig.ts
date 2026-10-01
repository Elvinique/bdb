import {
  CampaignConfig,
  CampaignPrinciple,
  LegislativePriority,
  MilestoneItem,
  CampaignEvent,
  NewsArticle,
  GalleryItem,
  DonationRecord,
  VolunteerRecord,
  CommunityFeedbackRecord,
  TransparencyData
} from '../types';

// Editable Placeholder Default Config (Matches requirements for presentation)
export const PLACEHOLDER_CONFIG: CampaignConfig = {
  candidateName: '[CANDIDATE NAME]',
  candidateTitle: 'Candidate for Federal House of Representatives',
  constituencyName: '[FEDERAL CONSTITUENCY]',
  stateName: '[STATE]',
  partyName: '[PARTY NAME]',
  campaignSlogan: 'A Stronger Voice for [FEDERAL CONSTITUENCY]',
  subSlogan: 'Service • Progress • Accountability',
  electionYear: '2027',
  campaignEmail: '[CAMPAIGN EMAIL]',
  campaignPhone: '[CAMPAIGN PHONE]',
  headquartersAddress: 'Plot [NUMBER], Campaign HQ Road, [COMMUNITY], [LGA], [STATE]',
  candidateBio: '[CANDIDATE BIO PLACEHOLDER]',
  professionalBackground: '[CANDIDATE PROFESSIONAL BACKGROUND PLACEHOLDER]',
  candidatePhotoUrl: '/assets/images/candidate-portrait.jpg',
  candidateSecondaryPhotoUrl: '/assets/images/candidate-secondary-portrait.jpg',
  heroPhotoUrl: '/assets/images/nigerian-youth-unity.jpg',
  communityPhotoUrl: '/assets/images/bori-youth-empowerment-workshop.jpg',
  socialLinks: {
    facebook: 'https://facebook.com/campaign',
    twitter: 'https://x.com/campaign',
    instagram: 'https://instagram.com/campaign',
    youtube: 'https://youtube.com/campaign',
    tiktok: 'https://tiktok.com/@campaign'
  },
  lgas: [
    {
      name: '[PRIMARY LGA]',
      wardsCount: 10,
      headquarters: '[COMMUNITY CENTRAL]',
      description: 'Commercial and administrative hub with diverse residential settlements and trade markets.',
      populationEst: '~280,000',
      keyNeeds: ['Drainage & Flood Management', 'Vocational Skill Centres', 'Primary Health Centre Upgrade'],
      priorityFocus: 'Youth employment hubs and urban market infrastructure'
    },
    {
      name: '[SECONDARY LGA]',
      wardsCount: 11,
      headquarters: '[COMMUNITY NORTH]',
      description: 'Dynamic mix of agrarian communities, artisan clusters, and growing residential zones.',
      populationEst: '~215,000',
      keyNeeds: ['Feeder Roads', 'Rural Electrification', 'Agricultural Storage & Micro-credit'],
      priorityFocus: 'Smallholder farmer support and clean water projects'
    }
  ]
};

// Realistic Sample Config for presentation toggle
export const SAMPLE_CANDIDATE_CONFIG: CampaignConfig = {
  candidateName: 'Engr. Buradum Baribefe Daniel',
  candidateTitle: 'Candidate for Federal House of Representatives',
  constituencyName: 'Khana/Gokana Federal Constituency',
  stateName: 'Rivers State',
  partyName: 'New Nigeria Peoples Party (NNPP)',
  partyAbbr: 'NNPP',
  partyLogoUrl: '/assets/images/party-logo.png',
  campaignPosterUrl: '/assets/images/official-poster.png',
  campaignSlogan: "Let's Build As One",
  subSlogan: 'The Beacon of Hope 2027 • Service • Competence • Grassroots Development',
  electionYear: '2027',
  campaignEmail: '[CAMPAIGN EMAIL]',
  campaignPhone: '[CAMPAIGN PHONE]',
  headquartersAddress: 'Port Harcourt, Rivers State, Nigeria',
  candidateBio: 'Buradum Baribefe Daniel is a dedicated Petroleum Engineer and certified Health, Safety, and Environment (HSE) professional with a passion for operational excellence, community safety, and environmental sustainability. With extensive hands-on experience in the energy sector, he brings a unique blend of technical expertise and a steadfast commitment to the well-being of Khana/Gokana Federal Constituency and the environment.',
  professionalBackground: 'Daniel has built a robust career ensuring the safety, integrity, and efficiency of critical infrastructure. His professional journey includes leading complex engineering operations—such as smart jet pump installations for major oil wells—and overseeing rigorous quality assurance and non-destructive testing (NDT) inspections. Working with reputable firms like Blueveld Nigeria Ltd and Babuvef Resources Ltd, he has demonstrated exceptional leadership in environmental remediation, emission monitoring, and spill response, always prioritizing a zero-incident culture and strict regulatory compliance. His foundational experience with the Nigerian Petroleum Development Company (NPDC) further solidified his deep understanding of energy operations, well intervention, and project engineering.',
  candidatePhotoUrl: '/assets/images/candidate-portrait.jpg',
  candidateSecondaryPhotoUrl: '/assets/images/candidate-secondary-portrait.jpg',
  heroPhotoUrl: '/assets/images/nigerian-youth-unity.jpg',
  communityPhotoUrl: '/assets/images/bori-youth-empowerment-workshop.jpg',
  socialLinks: {
    facebook: 'https://facebook.com/buradumdaniel',
    twitter: 'https://x.com/engr_buradum',
    instagram: 'https://instagram.com/engr_buradum',
    youtube: 'https://youtube.com/@engr_buradum',
    tiktok: 'https://tiktok.com/@engr_buradum'
  },
  lgas: [
    {
      name: 'Khana Local Government Area',
      wardsCount: 19,
      headquarters: 'Bori (Ogoni Educational & Commercial Capital)',
      description: 'The historic commercial, educational, and cultural heartbeat of the Ogoni people, home to Ken Saro-Wiwa Polytechnic, bustling agricultural markets, and vibrant youth communities.',
      populationEst: '410,000',
      keyNeeds: ['UNEP Ecological Water Remediation', 'Modern Agricultural Cold Storage in Bori', 'Tertiary Student Bursaries & Tech Hub'],
      priorityFocus: 'Agro-processing corridors, clean water infrastructure, youth vocational engineering, and market development'
    },
    {
      name: 'Gokana Local Government Area',
      wardsCount: 17,
      headquarters: 'Kpor',
      description: 'A resourceful and dynamic agrarian and coastal LGA spanning historic communities including Kpor, Bodo, Bomu, Mogho, and Dere, renowned for rich agricultural enterprise and artisanal craftsmanship.',
      populationEst: '345,000',
      keyNeeds: ['Coastal Fishery & Artisan Tool Grants', 'Upgraded Primary Healthcare with 24/7 Solar', 'Youth Vocational Skills & Drainage Works'],
      priorityFocus: 'Fisheries revitalization, maternal healthcare solarization, and smallholder farmer empowerment'
    }
  ]
};

export const CAMPAIGN_PRINCIPLES: CampaignPrinciple[] = [
  {
    id: 'listen',
    title: 'LISTEN',
    tagline: 'Grassroots Engagement',
    description: 'Understanding the genuine daily needs of our communities through continuous listening tours and ward townhalls.',
    iconName: 'Ear'
  },
  {
    id: 'represent',
    title: 'REPRESENT',
    tagline: 'Uncompromising Advocacy',
    description: 'Giving every constituent a courageous, coherent, and respected voice on the floor of the National Assembly.',
    iconName: 'Megaphone'
  },
  {
    id: 'deliver',
    title: 'DELIVER',
    tagline: 'Measurable Development',
    description: 'Translating legislative mandates and constituency interventions into tangible projects that lift community well-being.',
    iconName: 'CheckCircle2'
  },
  {
    id: 'accountability',
    title: 'ACCOUNTABILITY',
    tagline: 'Transparent Stewardship',
    description: 'Keeping citizens continuously informed through bi-annual open scorecards, town meetings, and open-book stewardship.',
    iconName: 'ShieldCheck'
  }
];

export const LEGISLATIVE_PRIORITIES: LegislativePriority[] = [
  {
    id: 'environment',
    title: 'Environmental Remediation & Sustainability',
    shortDescription: 'Advocating for comprehensive environmental cleanup and strict enforcement of safe operational practices.',
    detailedDescription: 'Drawing on his background as an HSE Lead and Petroleum Engineer specializing in produced water treatment, Daniel understands the severe environmental degradation in the region. He will advocate for comprehensive cleanup and robust environmental policies.',
    iconName: 'Leaf',
    challenge: 'Severe environmental degradation and inadequate safe operational practices by extractive industries in Khana/Gokana.',
    approach: 'Championing legislation that mandates rigorous emission monitoring, robust spill response capabilities, and mandatory ecological restoration projects.',
    impact: 'Restored agricultural lands, safer drinking water, and overall improved public health for the constituency.',
    keyInitiatives: [
      'Strict Emission Monitoring Mandates',
      'Mandatory Ecological Restoration Projects',
      'Community Health and Safety Awareness',
      'Sustainable Water Treatment Initiatives'
    ],
    legislativeFocus: 'Sponsoring bills for rigorous environmental oversight and funding for ecological restoration.'
  },
  {
    id: 'infrastructure',
    title: 'Infrastructure Integrity & Public Safety',
    shortDescription: 'Ensuring public and industrial projects meet global safety and quality standards.',
    detailedDescription: 'As a certified NDT Inspector and Quality Assurance professional, Daniel knows the risks of substandard infrastructure. He will ensure that all public and industrial infrastructure projects in the constituency meet global safety and quality standards.',
    iconName: 'ShieldCheck',
    challenge: 'Substandard infrastructure leading to reduced safety and frequent breakdowns of critical roads and facilities.',
    approach: 'Advocating for increased federal oversight and funding to upgrade local infrastructure using stringent QA/QC standards and modern engineering practices.',
    impact: 'Durable public infrastructure, reduced accidents, and a zero-incident culture in community development projects.',
    keyInitiatives: [
      'Stringent QA/QC Standards for Public Works',
      'Federal Oversight of Energy Facilities',
      'Upgrading Local Feeder Roads and Bridges',
      'Zero-Incident Community Infrastructure Safety Program'
    ],
    legislativeFocus: 'Advocating for increased funding and strict quality assurance in federal infrastructure budgets.'
  },
  {
    id: 'youth-empowerment',
    title: 'Youth Technical Empowerment',
    shortDescription: 'Equipping the youth with high-demand technical skills to thrive in modern industries.',
    detailedDescription: "Recognizing the gap between local youth unemployment and the demand for skilled technicians in the region's industries, Daniel will sponsor initiatives to establish local vocational training centers focused on advanced technical skills.",
    iconName: 'Wrench',
    challenge: "High youth unemployment despite a growing demand for skilled technicians in the region's industrial sectors.",
    approach: 'Sponsoring initiatives to establish local vocational training centers focused on advanced technical skills such as NDT, welding inspection, and safe rigging operations.',
    impact: 'Direct pathways to lucrative employment for young people, reducing poverty and increasing local economic retention.',
    keyInitiatives: [
      'Vocational Training Centers for NDT & Welding',
      'HSE Management Certification Programs',
      'Apprenticeships with Local Extractive Companies',
      'Youth Entrepreneurship & Technical Skill Grants'
    ],
    legislativeFocus: 'Legislating support for technical and vocational education and training (TVET) centers in the constituency.'
  }
];

export const CANDIDATE_MILESTONES: MilestoneItem[] = [
  {
    year: '2021',
    title: 'Academic Engineering Foundations',
    role: 'B.Tech, Petroleum Engineering',
    description: 'Earned degree in Petroleum Engineering from Rivers State University. Academic research focused on innovative, low-cost environmental remediation techniques.',
    category: 'education'
  },
  {
    year: '2020',
    title: 'Well Completion & Workover',
    role: 'Well Completion Intern, NPDC',
    description: 'Supported temporary abandonment programs (AKPO 114 & AKPO 127) and assisted in well intervention, choke changes, drilling, and completion engineering.',
    category: 'career'
  },
  {
    year: '2022',
    title: 'Environmental & Health Leadership',
    role: 'HSE Lead / Field Technician, Babuvef Resources Ltd',
    description: 'Supervised clean-up and remediation operations at oil wells and flow stations. Managed incident reporting, spill control, and staff safety training.',
    category: 'career'
  },
  {
    year: 'Present',
    title: 'Quality Assurance & Inspection',
    role: 'Field Inspector / Technician, Blueveld Nigeria Ltd',
    description: 'Led smart jet pump installations for major oil wells. Performed rigorous NDT inspections, tank system testing, and cleaning operations.',
    category: 'career'
  },
  {
    year: '2027',
    title: 'Nomination for Federal House of Representatives',
    role: 'NNPP Candidate (Khana/Gokana Federal Constituency)',
    description: 'Stepped forward under the banner "Let\'s Build As One", offering a technical, structured, and accountable approach to public representation.',
    category: 'politics'
  }
];

export const CAMPAIGN_EVENTS: CampaignEvent[] = [
  {
    id: 'evt-1',
    title: 'Constituency Town Hall: Community Listening Session',
    type: 'Town Hall',
    date: 'Saturday, March 28, 2026',
    time: '10:00 AM – 1:00 PM WAT',
    location: 'Community Hall, Central Civic Centre, [LGA]',
    lga: '[PRIMARY LGA]',
    description: 'An open microphone listening session for residents, market leaders, and community elders to directly share neighborhood priorities with the candidate.',
    capacity: 350,
    registeredCount: 284,
    isUpcoming: true
  },
  {
    id: 'evt-2',
    title: 'Youth & Tech Innovators Roundtable',
    type: 'Youth Engagement',
    date: 'Thursday, April 9, 2026',
    time: '3:00 PM – 5:30 PM WAT',
    location: 'Creative Hub & Innovation Centre, [COMMUNITY]',
    lga: '[PRIMARY LGA]',
    description: 'Interactive dialogue focused on digital skills legislation, startup seed funding, remote work opportunities, and vocational modernization.',
    capacity: 200,
    registeredCount: 165,
    isUpcoming: true
  },
  {
    id: 'evt-3',
    title: 'Market Leaders & Artisans Consultative Forum',
    type: 'Community Outreach',
    date: 'Tuesday, April 21, 2026',
    time: '11:00 AM – 2:00 PM WAT',
    location: 'Traders Association Hall, Commercial District',
    lga: '[SECONDARY LGA]',
    description: 'Meeting with market women, artisan guilds, mechanics, and petty traders to discuss cooperative loan access and regulatory protections.',
    capacity: 250,
    registeredCount: 190,
    isUpcoming: true
  },
  {
    id: 'evt-4',
    title: 'Women in Leadership & Grassroots Empowerment Symposium',
    type: 'Women’s Assembly',
    date: 'Saturday, May 2, 2026',
    time: '12:00 PM – 3:30 PM WAT',
    location: 'Constituency Events Pavilion, [HEADQUARTERS]',
    lga: '[PRIMARY LGA]',
    description: 'Focusing on women economic independence, maternal healthcare facilities, education subsidies, and gender-inclusive community leadership.',
    capacity: 300,
    registeredCount: 220,
    isUpcoming: true
  }
];

export const NEWS_ARTICLES: NewsArticle[] = [
  {
    id: 'news-1',
    title: 'Candidate Concludes Multi-Ward Listening Tour: Pledges Accountable Representation',
    slug: 'candidate-concludes-multi-ward-listening-tour',
    category: 'Campaign',
    date: 'March 2, 2026',
    readTime: '4 min read',
    excerpt: 'Over 10 days of community consultations across all wards revealed widespread calls for improved drainage, youth tech hubs, and healthcare solarization.',
    content: [
      'In continuation of our citizen-first engagement strategy, [CANDIDATE NAME] successfully concluded a comprehensive multi-ward listening tour across [FEDERAL CONSTITUENCY].',
      'Meeting with traditional elders, youth leaders, artisans, and women cooperatives, the candidate emphasized that effective lawmaking must directly reflect the lived daily reality of the people on the streets.',
      '"We are not entering the National Assembly to sit in air-conditioned chambers detached from our people," [CANDIDATE NAME] declared. "Our mandate is to bring the resources, the infrastructure interventions, and the opportunities directly back home to every ward."',
      'The feedback gathered across the sessions has been formally integrated into our detailed Legislative Roadmap document.'
    ],
    imageUrl: '/assets/images/bori-youth-empowerment-workshop.jpg',
    author: 'Directorate of Media & Communications'
  },
  {
    id: 'news-2',
    title: 'Policy Brief: The Strategic Blueprint for Youth Employment & Technical Skills in [FEDERAL CONSTITUENCY]',
    slug: 'policy-brief-youth-employment-technical-skills',
    category: 'Policy',
    date: 'February 24, 2026',
    readTime: '6 min read',
    excerpt: 'Detailed review of our 4-pillar youth empowerment plan targeting 2,500 new technical and digital vocations in the first legislative term.',
    content: [
      'Youth underemployment in our constituency cannot be resolved by seasonal handouts or one-off political giveaways. It requires structural, enduring pathways.',
      'Our newly released policy brief details four specific pillars: Digital Literacy Incubators, Artisan Modernization Kits, Bank of Industry Micro-Credit Linkages, and Public Sector Apprenticeships.',
      'Through partnerships with local tech enterprises and accredited vocational institutes, our office will sponsor accredited certifications in software engineering, solar system installation, modern fashion production, and automotive diagnostic tech.',
      'The blueprint will be presented in detail at the upcoming Youth & Tech Innovators Roundtable.'
    ],
    imageUrl: '/assets/images/nigerian-youth-unity.jpg',
    author: 'Policy & Research Directorate'
  },
  {
    id: 'news-3',
    title: 'Volunteer Corps Surpasses 1,200 Registered Grassroots Organizers',
    slug: 'volunteer-corps-surpasses-1200-organizers',
    category: 'Updates',
    date: 'February 15, 2026',
    readTime: '3 min read',
    excerpt: 'Enthusiasm continues to surge across communities as university students, professionals, market traders, and retirees register as ward advocates.',
    content: [
      'The campaign headquarters is proud to announce that over 1,200 dedicated citizens have signed up as registered campaign volunteers across all wards in [FEDERAL CONSTITUENCY].',
      'From digital media advocacy to door-to-door community canvassing, these volunteers represent the true heart and engine of our people-driven movement.',
      'Orientation and training workshops for polling unit captains and community liaisons will commence in the coming weeks, adhering to peaceful, respectful, and civic-minded voter engagement principles.',
      'We welcome every citizen who believes in responsible representation to join our growing movement today.'
    ],
    imageUrl: '/assets/images/nigerian-community-hands.jpg',
    author: 'Grassroots Mobilization Directorate'
  },
  {
    id: 'news-4',
    title: 'Community Dialogue: Addressing Perennial Drainage & Flooding Challenges',
    slug: 'community-dialogue-drainage-flooding',
    category: 'Community',
    date: 'January 30, 2026',
    readTime: '5 min read',
    excerpt: 'Candidate convenes town meeting with resident associations to formulate actionable legislative advocacy for federal ecological intervention.',
    content: [
      'During an emergency community dialogue with resident association executives and community development committees (CDCs), [CANDIDATE NAME] reviewed critical flood-prone corridors in [LGA].',
      '"Flooding damages small business merchandise, disrupts schooling, and creates recurring health hazards. As your representative, I will sponsor urgent motions and interface directly with FERMA and the Federal Ministry of Environment," [CANDIDATE NAME] stated.',
      'An engineering assessment group composed of volunteer civil engineers from our constituency has been commissioned to map the highest risk channels to support our legislative petitions.'
    ],
    imageUrl: '/assets/images/bori-civic-consultation.jpg',
    author: 'Constituency Relations Office'
  },
  {
    id: 'news-5',
    title: 'Empowering Women Entrepreneurs: Market Cooperative Listening Session',
    slug: 'empowering-women-entrepreneurs-market-cooperative',
    category: 'Community',
    date: 'January 18, 2026',
    readTime: '4 min read',
    excerpt: 'Market women leaders share firsthand perspectives on microcredit bottlenecks, multiple levies, and sanitary infrastructure.',
    content: [
      'At a lively and constructive consultative forum held with leaders of diverse market associations, [CANDIDATE NAME] engaged directly on matters of financial inclusion, cooperative grants, and workplace dignity.',
      'The market leaders pointed to high interest rates charged by informal moneylenders and the lack of clean potable water in major trade stalls as immediate challenges.',
      '[CANDIDATE NAME] committed to prioritizing zero-interest cooperative rotating funds and market facility rehabilitation as central components of the campaign manifesto.'
    ],
    imageUrl: '/assets/images/official-poster.png',
    author: 'Women & Family Mobilization Team'
  },
  {
    id: 'news-6',
    title: 'Campaign Finance & Resource Integrity: Our Commitment to Public Transparency',
    slug: 'campaign-finance-resource-integrity',
    category: 'Policy',
    date: 'January 05, 2026',
    readTime: '5 min read',
    excerpt: 'Setting a new benchmark for Nigerian political campaigns through open reporting of voluntary public contributions and expenditure.',
    content: [
      'In demonstration of our foundational core value of accountability, the campaign has launched the Campaign Transparency Portal.',
      'Citizens can view how every voluntary donation is utilized—from community townhalls and voter education brochures to digital outreach.',
      '"Accountability is not a slogan we save for after elections; it must govern how we conduct our campaign from day one," [CANDIDATE NAME] stated during the press briefing.',
      'The campaign continues to operate strictly within electoral guidelines and ethical standards.'
    ],
    imageUrl: '/assets/images/nigerian-community-hands.jpg',
    author: 'Finance & Compliance Committee'
  }
];

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-1',
    title: 'Youth & Stakeholders Empowerment Workshop in Bori',
    category: 'Community',
    location: 'Bori Civic Center, Khana LGA',
    date: 'February 2026',
    imageUrl: '/assets/images/bori-youth-empowerment-workshop.jpg',
    caption: 'Candidate and community youth leaders during an interactive empowerment and legislative planning workshop in Bori.'
  },
  {
    id: 'gal-2',
    title: 'Interactive Dialogue with Young Tech Entrepreneurs & Creators',
    category: 'Youth',
    location: 'Innovation Hub, [LGA]',
    date: 'February 2026',
    imageUrl: '/assets/images/nigerian-youth-unity.jpg',
    caption: 'Discussing digital economy legislation, remote work infrastructure, and seed grants.'
  },
  {
    id: 'gal-3',
    title: 'Meeting with Market Women Executives & Artisans',
    category: 'Women',
    location: 'Central Market Pavilion',
    date: 'January 2026',
    imageUrl: '/assets/images/nigerian-youth-unity.jpg',
    caption: 'Listening to concerns regarding microcredit bottlenecks and market sanitary facilities.'
  },
  {
    id: 'gal-4',
    title: 'Door-to-Door Civic Mobilization & Voter Education',
    category: 'Outreach',
    location: 'Ward 4 Residential District',
    date: 'January 2026',
    imageUrl: '/assets/images/nigerian-community-hands.jpg',
    caption: 'Volunteer organizers sharing the campaign legislative manifesto with families.'
  },
  {
    id: 'gal-5',
    title: 'Civic Consultation & Town Hall Meeting in Bori',
    category: 'Meetings',
    location: 'Bori Town Hall, Khana LGA',
    date: 'January 2026',
    imageUrl: '/assets/images/bori-civic-consultation.jpg',
    caption: 'Engaging community elders, leaders, and youth on infrastructure and economic priorities in Bori.'
  },
  {
    id: 'gal-6',
    title: 'Mass Community Town Hall & Open Floor Q&A',
    category: 'Events',
    location: 'Civic Auditorium',
    date: 'December 2025',
    imageUrl: '/assets/images/nigerian-house-of-reps.jpg',
    caption: 'An unscripted open microphone session answering tough citizen questions.'
  }
];

export const INITIAL_TRANSPARENCY_DATA: TransparencyData = {
  totalContributionsAmount: 48500000, // ₦48.5M baseline campaign contributions
  supporterCount: 4280,
  eventsCompleted: 24,
  activeVolunteers: 1240,
  resourceAllocation: [
    {
      category: 'Community Town Halls & Field Engagement',
      percentage: 35,
      amount: 16975000,
      description: 'Ward townhalls, public listening sessions, sound & venue logistics, grassroots meetings.',
      color: '#047857' // emerald-700
    },
    {
      category: 'Civic Education & Voter Sensitization',
      percentage: 25,
      amount: 12125000,
      description: 'Community flyers, audio-visual translations, radio public announcements, grassroots policy guides.',
      color: '#0284c7' // sky-600
    },
    {
      category: 'Constituency Ward Office Operations',
      percentage: 20,
      amount: 9700000,
      description: 'Community listening desk rent, staff stipends, communication devices, outreach volunteers support.',
      color: '#d97706' // amber-600
    },
    {
      category: 'Digital Transparency & Media Directorate',
      percentage: 12,
      amount: 5820000,
      description: 'Website maintenance, live streaming equipment, video documentary production, cyber-defense.',
      color: '#7c3aed' // purple-600
    },
    {
      category: 'Statutory Compliance & Independent Auditing',
      percentage: 8,
      amount: 3880000,
      description: 'Certified financial accounting, legal filings with INEC, independent transparency audits.',
      color: '#475569' // slate-600
    }
  ]
};

export const INITIAL_DONATIONS: DonationRecord[] = [
  {
    id: 'DON-9481',
    donorName: 'Dr. Kelechi Nwankwo',
    email: 'k.nwankwo@example.com',
    phone: '+234 802 334 5566',
    amount: 50000,
    frequency: 'one-time',
    lga: '[PRIMARY LGA]',
    state: '[STATE]',
    paymentMethod: 'Bank Transfer',
    reference: 'REF-TX-883921',
    date: '2026-03-08',
    status: 'Verified'
  },
  {
    id: 'DON-9482',
    donorName: 'Hajia Fatima Garba',
    email: 'fatima.g@example.com',
    phone: '+234 803 111 2233',
    amount: 100000,
    frequency: 'one-time',
    lga: '[SECONDARY LGA]',
    state: '[STATE]',
    paymentMethod: 'Debit Card',
    reference: 'REF-TX-883922',
    date: '2026-03-08',
    status: 'Verified'
  },
  {
    id: 'DON-9483',
    donorName: 'Tunde Bakare',
    email: 'tunde.b@example.com',
    phone: '+234 809 777 8899',
    amount: 10000,
    frequency: 'monthly',
    lga: '[PRIMARY LGA]',
    state: '[STATE]',
    paymentMethod: 'USSD',
    reference: 'REF-TX-883923',
    date: '2026-03-07',
    status: 'Verified'
  },
  {
    id: 'DON-9484',
    donorName: 'Mrs. Chinwe Ebere',
    email: 'chinwe.e@example.com',
    phone: '+234 814 445 5566',
    amount: 25000,
    frequency: 'one-time',
    lga: '[PRIMARY LGA]',
    state: '[STATE]',
    paymentMethod: 'Bank Transfer',
    reference: 'REF-TX-883924',
    date: '2026-03-06',
    status: 'Verified'
  },
  {
    id: 'DON-9485',
    donorName: 'Youth For Good Governance Club',
    email: 'info@youthgov.ng',
    phone: '+234 805 998 8776',
    amount: 50000,
    frequency: 'one-time',
    lga: '[SECONDARY LGA]',
    state: '[STATE]',
    paymentMethod: 'Debit Card',
    reference: 'REF-TX-883925',
    date: '2026-03-05',
    status: 'Verified'
  }
];

export const INITIAL_VOLUNTEERS: VolunteerRecord[] = [
  {
    id: 'VOL-101',
    fullName: 'Emeka Joshua Okafor',
    email: 'emeka.j@example.com',
    phone: '+234 803 123 4567',
    lga: '[PRIMARY LGA]',
    ward: 'Ward 03 (Central)',
    community: 'Oregun Junction',
    areas: ['Community mobilisation', 'Event support'],
    dateJoined: '2026-03-07',
    status: 'Active'
  },
  {
    id: 'VOL-102',
    fullName: 'Aisha Lawal',
    email: 'aisha.lawal@example.com',
    phone: '+234 806 234 5678',
    lga: '[SECONDARY LGA]',
    ward: 'Ward 07',
    community: 'Alade Market Area',
    areas: ['Digital media', 'Social media'],
    dateJoined: '2026-03-06',
    status: 'Active'
  },
  {
    id: 'VOL-103',
    fullName: 'Segun Adebayo',
    email: 's.adebayo@example.com',
    phone: '+234 812 345 6789',
    lga: '[PRIMARY LGA]',
    ward: 'Ward 02',
    community: 'Alausa Phase 2',
    areas: ['Technology', 'Research'],
    dateJoined: '2026-03-05',
    status: 'Active'
  },
  {
    id: 'VOL-104',
    fullName: 'Blessing Udoh',
    email: 'blessing.u@example.com',
    phone: '+234 818 765 4321',
    lga: '[PRIMARY LGA]',
    ward: 'Ward 05',
    community: 'GRA Extension',
    areas: ['Photography / Video', 'Communications'],
    dateJoined: '2026-03-04',
    status: 'Contacted'
  },
  {
    id: 'VOL-105',
    fullName: 'Ibrahim Danjuma',
    email: 'i.danjuma@example.com',
    phone: '+234 802 888 9900',
    lga: '[SECONDARY LGA]',
    ward: 'Ward 09',
    community: 'Artisan Village',
    areas: ['Community mobilisation', 'Fundraising'],
    dateJoined: '2026-03-03',
    status: 'Active'
  }
];

export const INITIAL_FEEDBACK: CommunityFeedbackRecord[] = [
  {
    id: 'CFB-201',
    fullName: 'Barine Dornu',
    email: 'barine.d@example.com',
    phone: '+234 803 765 4321',
    lga: '[PRIMARY LGA]',
    ward: 'Ward 04',
    community: 'Bori Main Town Axis',
    topic: 'Roads & Infrastructure',
    message: 'The collector drainage behind our community road is completely silted. When the rainy season starts in May, over 40 shops get flooded. We need urgent federal ecological intervention.',
    dateSubmitted: '2026-03-08',
    status: 'Logged for Manifesto'
  },
  {
    id: 'CFB-202',
    fullName: 'Grace Chukwuma',
    email: 'grace.c@example.com',
    phone: '+234 813 999 8877',
    lga: '[SECONDARY LGA]',
    ward: 'Ward 01',
    community: 'Model Primary School Zone',
    topic: 'Education',
    message: 'Our public secondary school currently has over 85 students squeezed in a single classroom with only 25 usable desks. Please push for UBEC classroom renovation.',
    dateSubmitted: '2026-03-07',
    status: 'Reviewed'
  },
  {
    id: 'CFB-203',
    fullName: 'Mustapha Bello',
    email: 'm.bello@example.com',
    phone: '+234 809 112 2334',
    lga: '[PRIMARY LGA]',
    ward: 'Ward 06',
    community: 'Commercial Axis',
    topic: 'Small Business',
    message: 'Multiple task forces harass small shop owners with arbitrary sanitation and radio levies daily. We need a bill that harmonizes local business taxation.',
    dateSubmitted: '2026-03-06',
    status: 'Logged for Manifesto'
  },
  {
    id: 'CFB-204',
    fullName: 'Janet Ogundipe',
    email: 'janet.o@example.com',
    phone: '+234 802 555 4433',
    lga: '[PRIMARY LGA]',
    ward: 'Ward 02',
    community: 'General Hospital Road',
    topic: 'Healthcare',
    message: 'The local primary health centre lacks round-the-clock solar power. At night, nurses struggle with phone torches during emergency deliveries.',
    dateSubmitted: '2026-03-05',
    status: 'Reviewed'
  }
];
