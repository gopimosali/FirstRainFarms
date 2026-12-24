export type SupportedLocale = 'en' | 'te' | 'hi' | 'ta' | 'kn';

export interface LocaleMeta {
  code: SupportedLocale;
  nativeLabel: string;
  shortLabel: string;
  englishName: string;
}

export const SUPPORTED_LOCALES: LocaleMeta[] = [
  { code: 'en', nativeLabel: 'English', shortLabel: 'EN', englishName: 'English' },
  { code: 'te', nativeLabel: 'తెలుగు', shortLabel: 'తె', englishName: 'Telugu' },
  { code: 'hi', nativeLabel: 'हिन्दी', shortLabel: 'हि', englishName: 'Hindi' },
  { code: 'ta', nativeLabel: 'தமிழ்', shortLabel: 'த', englishName: 'Tamil' },
  { code: 'kn', nativeLabel: 'ಕನ್ನಡ', shortLabel: 'ಕ', englishName: 'Kannada' },
];

export interface StorefrontCopy {
  announcementDomestic: string;
  announcementExportPrefix: string;
  announcementExportSuffix: string;
  nav: {
    shop: string;
    seasonal: string;
    combosGifting: string;
    globalShipping: string;
    tracePack: string;
    ourStory: string;
    shopAll: string;
    pantryAisles: string;
    waysToShop: string;
    featuredHarvest: string;
    trialPacks: string;
    freshThisMonth: string;
    exportReady: string;
    bestsellers: string;
    gheeOils: string;
    spices: string;
    pickles: string;
    millets: string;
    basket: string;
    home: string;
    harvests: string;
  };
  hero: {
    eyebrow: string;
    headlinePrefix: string;
    headlineAccent: string;
    subcopy: string;
    primaryCta: string;
    secondaryCta: string;
    metricTrace: string;
    metricFefo: string;
    metricExport: string;
  };
  sections: {
    shopByCraftEyebrow: string;
    shopByCraftTitle: string;
    allCategories: string;
    flagshipsEyebrow: string;
    flagshipsTitle: string;
    startTrial: string;
    traceEyebrow: string;
    traceTitle: string;
    traceBody: string;
    reviewsEyebrow: string;
    reviewsTitle: string;
  };
  cart: {
    title: string;
    emptyTitle: string;
    emptyBody: string;
    emptyCta: string;
    checkoutCta: string;
    giftLabel: string;
  };
}

export const TRANSLATIONS: Record<SupportedLocale, StorefrontCopy> = {
  en: {
    announcementDomestic: 'Free delivery across India on orders above ₹999',
    announcementExportPrefix: 'Weekly Worldwide Shipping',
    announcementExportSuffix: '· Order by Wednesday 11:59 PM IST for Friday dispatch',
    nav: {
      shop: 'Shop',
      seasonal: 'Seasonal',
      combosGifting: 'Combos & Gifting',
      globalShipping: 'Global Shipping',
      tracePack: 'Trace a Pack',
      ourStory: 'Our Story',
      shopAll: 'All Village Harvests',
      pantryAisles: 'Pantry Aisles',
      waysToShop: 'Ways to Shop',
      featuredHarvest: 'Fresh Batch Spotlight',
      trialPacks: 'First-Time Trial Packs',
      freshThisMonth: 'Fresh This Month',
      exportReady: 'Export-Ready Packs',
      bestsellers: 'Family Bestsellers',
      gheeOils: 'Dairy & Cold-Pressed Oils',
      spices: 'Sun-Dried Spices',
      pickles: 'Homemade Pickles',
      millets: 'Unpolished Millets & Grains',
      basket: 'Cart',
      home: 'Home',
      harvests: 'Shop',
    },
    hero: {
      eyebrow: 'Direct From Village Farmers',
      headlinePrefix: 'Life Grows Here,',
      headlineAccent: 'Naturally.',
      subcopy:
        'Pure cow ghee, cold-pressed oils, sun-dried spices, millets, and homemade pickles—straight from Indian village farmers to your kitchen. Scan the QR code on every pack to see where it came from.',
      primaryCta: 'Shop Now',
      secondaryCta: 'Our Village Story',
      metricTrace: 'QR Origin Code',
      metricFefo: 'Always Fresh Stock',
      metricExport: 'Ships Every Friday',
    },
    sections: {
      shopByCraftEyebrow: 'Shop by Category',
      shopByCraftTitle: 'Pure Village Foods',
      allCategories: 'View All',
      flagshipsEyebrow: 'Popular Products',
      flagshipsTitle: 'Fresh From Our Villages',
      startTrial: 'Try Small Packs',
      traceEyebrow: 'Know Your Food',
      traceTitle: 'Scan the QR Code on Every Pack.',
      traceBody:
        'Every pack comes with a QR code. Scan it to see which village it came from, when it was harvested and packed, and its best-before date.',
      reviewsEyebrow: 'Customer Reviews',
      reviewsTitle: 'Loved by Families in India & Abroad',
    },
    cart: {
      title: 'Your Cart',
      emptyTitle: 'Your cart is empty',
      emptyBody: 'Start with a small trial pack of pure cow ghee or village turmeric powder.',
      emptyCta: 'Shop Products',
      checkoutCta: 'Proceed to Checkout',
      giftLabel: 'Send as a gift (hides prices on the bill)',
    },
  },
  te: {
    announcementDomestic:
      '₹999 పైగా ఆర్డర్లకు భారతదేశమంతటా ఉచిత డెలివరీ · ప్రతి ప్యాక్‌పై QR బ్యాచ్ ట్రాకింగ్',
    announcementExportPrefix: 'వారాంతపు అంతర్జాతీయ రవాణా',
    announcementExportSuffix: '· శుక్రవారం ఫ్లైట్ కోసం బుధవారం 23:59 IST లోపు ఆర్డర్ చేయండి',
    nav: {
      shop: 'షాప్',
      seasonal: 'సీజనల్ పంటలు',
      combosGifting: 'కాంబోలు & బహుమతులు',
      globalShipping: 'విదేశీ రవాణా',
      tracePack: 'ప్యాక్ QR తనిఖీ',
      ourStory: 'మా కథ',
      shopAll: 'అన్ని గ్రామ ఉత్పత్తులు',
      pantryAisles: 'ఆహార విభాగాలు',
      waysToShop: 'కొనుగోలు మార్గాలు',
      featuredHarvest: 'ఈ నెల ప్రత్యేక బ్యాచ్',
      trialPacks: 'ట్రయల్ ప్యాక్స్',
      freshThisMonth: 'ఈ నెల తాజా పంటలు',
      exportReady: 'ఎగుమతి ఉత్పత్తులు',
      bestsellers: 'ఎక్కువగా కొనేవి',
      gheeOils: 'నెయ్యి & గానుగ నూనెలు',
      spices: 'ఎండబెట్టిన మసాలాలు',
      pickles: 'ఇంటి పచ్చళ్లు',
      millets: 'చిరుధాన్యాలు & ధాన్యాలు',
      basket: 'బుట్ట',
      home: 'హోమ్',
      harvests: 'షాప్',
    },
    hero: {
      eyebrow: 'డిసెంబర్ గ్రామ పంట బ్యాచ్',
      headlinePrefix: 'ప్రకృతితో పెరిగే',
      headlineAccent: 'స్వచ్ఛమైన రుచి.',
      subcopy:
        'చేతితో చిలికిన A2 బిలోనా ఆవు నెయ్యి, గానుగ వేరుశనగ నూనె, ఎండలో ఆరబెట్టిన పసుపు మరియు ఆవకాయ—నేరుగా గ్రామ రైతుల నుండి, ప్రతి ప్యాక్‌పై QR పంట వివరాలు.',
      primaryCta: 'పంటలను చూడండి',
      secondaryCta: 'మా గ్రామాల కథ',
      metricTrace: 'QR బ్యాచ్ హామీ',
      metricFefo: 'తాజాదనం హామీ',
      metricExport: 'శుక్రవారం విదేశీ రవాణా',
    },
    sections: {
      shopByCraftEyebrow: 'గ్రామ సంప్రదాయం',
      shopByCraftTitle: 'ఐదు స్వచ్ఛమైన గ్రామ ఆహార విభాగాలు',
      allCategories: 'అన్ని విభాగాలు',
      flagshipsEyebrow: 'తాజా బ్యాచ్‌లు',
      flagshipsTitle: 'ఈ నెల తాజా పంటలు',
      startTrial: 'ట్రయల్ ప్యాక్స్ చూడండి',
      traceEyebrow: 'పూర్తి పారదర్శకత',
      traceTitle: 'ప్రతి ప్యాక్‌కు తన స్వంత పంట చరిత్ర ఉంటుంది.',
      traceBody:
        'ఏ గ్రామం నుండి వచ్చిందో, ఎప్పుడు పండిందో, FSSAI నంబర్ మరియు గడువు తేదీని ప్రతి ప్యాక్‌పై ఉన్న QR కోడ్ ద్వారా తెలుసుకోండి.',
      reviewsEyebrow: 'ధృవీకరించిన కుటుంబాలు',
      reviewsTitle: 'భారతదేశం & విదేశాలలో నమ్మకం',
    },
    cart: {
      title: 'మీ ఫామ్ బుట్ట',
      emptyTitle: 'మీ బుట్ట ఖాళీగా ఉంది',
      emptyBody: 'A2 ఆవు నెయ్యి ట్రయల్ ప్యాక్ లేదా దుగ్గిరాల పసుపుతో ప్రారంభించండి.',
      emptyCta: 'తాజా పంటలను చూడండి',
      checkoutCta: 'ప్రీపెయిడ్ చెక్అవుట్ (తదుపరి దశ)',
      giftLabel: 'బహుమతిగా పంపండి (ధర కనిపించదు)',
    },
  },
  hi: {
    announcementDomestic:
      '₹999 से ऊपर भारत भर में मुफ़्त सुरक्षित डिलीवरी · हर पैक पर QR बैच ट्रैकिंग',
    announcementExportPrefix: 'साप्ताहिक अंतरराष्ट्रीय शिपिंग',
    announcementExportSuffix: '· शुक्रवार की उड़ान के लिए बुधवार 23:59 IST तक ऑर्डर करें',
    nav: {
      shop: 'खरीदारी',
      seasonal: 'मौसमी फ़सल',
      combosGifting: 'कॉम्बो और उपहार',
      globalShipping: 'विदेश शिपिंग',
      tracePack: 'पैक QR जांचें',
      ourStory: 'हमारी कहानी',
      shopAll: 'सभी ग्रामीण उत्पाद',
      pantryAisles: 'खाद्य श्रेणियाँ',
      waysToShop: 'खरीदारी के तरीके',
      featuredHarvest: 'ताज़ा बैच हाइलाइट',
      trialPacks: 'ट्रायल पैक्स',
      freshThisMonth: 'इस महीने की ताज़ा फ़सल',
      exportReady: 'विदेश के लिए उपलब्ध',
      bestsellers: 'सबसे पसंदीदा',
      gheeOils: 'घी और घानी तेल',
      spices: 'धूप में सुखाए मसाले',
      pickles: 'घर के बने अचार',
      millets: 'बिना पॉलिश मिलेट्स',
      basket: 'टोकरी',
      home: 'होम',
      harvests: 'खरीदारी',
    },
    hero: {
      eyebrow: 'दिसंबर स्मॉल-बैच फ़सल',
      headlinePrefix: 'जहाँ जीवन उगता है,',
      headlineAccent: 'स्वाभाविक रूप से।',
      subcopy:
        'हाथ से मथा A2 बिलोना गाय का घी, लकड़ी की घानी का मूंगफली तेल, धूप में सुखाई हल्दी और पारंपरिक अचार—सीधे सत्यापित भारतीय किसानों से, हर पैक पर QR बैच प्रमाणपत्र के साथ।',
      primaryCta: 'ताज़ा फ़सल देखें',
      secondaryCta: 'हमारे गाँवों की कहानी',
      metricTrace: 'QR बैच प्रमाणित',
      metricFefo: 'ताज़गी की गारंटी',
      metricExport: 'शुक्रवार ग्लोबल शिपिंग',
    },
    sections: {
      shopByCraftEyebrow: 'पारंपरिक स्वाद',
      shopByCraftTitle: 'पाँच प्रामाणिक ग्रामीण श्रेणियाँ',
      allCategories: 'सभी श्रेणियाँ',
      flagshipsEyebrow: 'छोटे बैच की शुद्धता',
      flagshipsTitle: 'इस महीने के ताज़ा उत्पाद',
      startTrial: 'ट्रायल पैक्स से शुरू करें',
      traceEyebrow: 'पूर्ण पारदर्शिता',
      traceTitle: 'हर पैक के साथ उसकी अपनी फ़सल का इतिहास।',
      traceBody:
        'किसी भी फर्स्ट रेन फ़ार्म्स पैक का QR कोड स्कैन करें और गाँव, कटाई की तारीख़, FSSAI लाइसेंस और ताज़गी की पूरी जानकारी देखें।',
      reviewsEyebrow: 'सत्यापित परिवार',
      reviewsTitle: 'भारत और विदेशों में भरोसेमंद',
    },
    cart: {
      title: 'आपकी फ़ार्म टोकरी',
      emptyTitle: 'आपकी टोकरी खाली है',
      emptyBody: 'A2 बिलोना गाय के घी या शुद्ध हल्दी के ट्रायल पैक से शुरुआत करें।',
      emptyCta: 'उत्पाद देखें',
      checkoutCta: 'प्रीपेड चेकआउट पर जाएँ',
      giftLabel: 'उपहार के रूप में भेजें (कीमत नहीं दिखेगी)',
    },
  },
  ta: {
    announcementDomestic:
      '₹999க்கு மேல் இந்தியா முழுவதும் இலவச டெலிவரி · ஒவ்வொரு பேக்கிலும் QR பேட்ச் விவரம்',
    announcementExportPrefix: 'வாராந்திர சர்வதேச அனுப்புதல்',
    announcementExportSuffix: '· வெள்ளி அனுப்புதலுக்கு புதன் 23:59 IST முன் ஆர்டர் செய்க',
    nav: {
      shop: 'கடை',
      seasonal: 'பருவகால அறுவடை',
      combosGifting: 'கூட்டு & பரிசுகள்',
      globalShipping: 'உலக அனுப்புதல்',
      tracePack: 'பேக் QR சரிபார்',
      ourStory: 'எங்கள் கதை',
      shopAll: 'அனைத்து கிராம பொருட்கள்',
      pantryAisles: 'உணவு பிரிவுகள்',
      waysToShop: 'வாங்கும் வழிகள்',
      featuredHarvest: 'சிறப்பு புதிய பேட்ச்',
      trialPacks: 'ட்ரையல் பேக்ஸ்',
      freshThisMonth: 'இந்த மாத புதியவை',
      exportReady: 'ஏற்றுமதி பொருட்கள்',
      bestsellers: 'அதிகம் விற்பனையாகும்',
      gheeOils: 'நெய் & மரச்செக்கு எண்ணெய்',
      spices: 'இயற்கை மசாலாக்கள்',
      pickles: 'வீட்டு ஊறுகாய்',
      millets: 'சிறுதானியங்கள்',
      basket: 'கூடை',
      home: 'முகப்பு',
      harvests: 'கடை',
    },
    hero: {
      eyebrow: 'டிசம்பர் கிராம அறுவடை',
      headlinePrefix: 'இயற்கையுடன் வளரும்',
      headlineAccent: 'தூய சுவை.',
      subcopy:
        'கையால் கடைந்த A2 பிலோனா பசு நெய், மரச்செக்கு கடலை எண்ணெய், வெயிலில் உலர்த்திய மஞ்சள் மற்றும் பாரம்பரிய ஊறுகாய்—நேரடியாக கிராம விவசாயிகளிடமிருந்து.',
      primaryCta: 'அறுவடையை காண்க',
      secondaryCta: 'எங்கள் கிராமக் கதை',
      metricTrace: 'QR பேட்ச் உறுதி',
      metricFefo: 'புத்துணர்ச்சி உறுதி',
      metricExport: 'வெள்ளி உலக அனுப்புதல்',
    },
    sections: {
      shopByCraftEyebrow: 'பாரம்பரிய உணவுகள்',
      shopByCraftTitle: 'ஐந்து தூய கிராம உணவு பிரிவுகள்',
      allCategories: 'அனைத்து பிரிவுகள்',
      flagshipsEyebrow: 'சிறிய தொகுப்பு',
      flagshipsTitle: 'இந்த மாத புதிய அறுவடைகள்',
      startTrial: 'ட்ரையல் பேக்ஸ்',
      traceEyebrow: 'முழு வெளிப்படைத்தன்மை',
      traceTitle: 'ஒவ்வொரு பேக்கிற்கும் அதன் அறுவடை வரலாறு உண்டு.',
      traceBody:
        'எந்த கிராமம், அறுவடை தேதி, FSSAI சான்றிதழ் ஆகியவற்றை QR குறியீடு மூலம் உடனே அறியலாம்.',
      reviewsEyebrow: 'சரிபார்க்கப்பட்ட குடும்பங்கள்',
      reviewsTitle: 'இந்தியா & வெளிநாடுகளில் நம்பிக்கை',
    },
    cart: {
      title: 'உங்கள் பண்ணை கூடை',
      emptyTitle: 'உங்கள் கூடை காலியாக உள்ளது',
      emptyBody: 'A2 பசு நெய் அல்லது சேலம் மஞ்சள் ட்ரையல் பேக்குடன் தொடங்குங்கள்.',
      emptyCta: 'பொருட்களை காண்க',
      checkoutCta: 'ப்ரீபெய்ட் செக்அவுட்',
      giftLabel: 'பரிசாக அனுப்புக (விலை தெரியாது)',
    },
  },
  kn: {
    announcementDomestic:
      '₹999 ಮೇಲ್ಪಟ್ಟ ಆರ್ಡರ್‌ಗಳಿಗೆ ಭಾರತದಾದ್ಯಂತ ಉಚಿತ ಡೆಲಿವರಿ · ಪ್ರತಿ ಪ್ಯಾಕ್‌ನಲ್ಲಿ QR ಬ್ಯಾಚ್ ವಿವರ',
    announcementExportPrefix: 'ವಾರಾಂತ್ಯದ ಅಂತರರಾಷ್ಟ್ರೀಯ ಸಾಗಣೆ',
    announcementExportSuffix: '· ಶುಕ್ರವಾರದ ರವಾನೆಗೆ ಬುಧವಾರ 23:59 IST ಒಳಗೆ ಆರ್ಡರ್ ಮಾಡಿ',
    nav: {
      shop: 'ಅಂಗಡಿ',
      seasonal: 'ಋತುಮಾನದ ಬೆಳೆ',
      combosGifting: 'ಕಾಂಬೊ ಮತ್ತು ಉಡುಗೊರೆ',
      globalShipping: 'ವಿದೇಶಿ ಸಾಗಣೆ',
      tracePack: 'ಪ್ಯಾಕ್ QR ಪರಿಶೀಲಿಸಿ',
      ourStory: 'ನಮ್ಮ ಕಥೆ',
      shopAll: 'ಎಲ್ಲಾ ಗ್ರಾಮೀಣ ಉತ್ಪನ್ನಗಳು',
      pantryAisles: 'ಆಹಾರ ವಿಭಾಗಗಳು',
      waysToShop: 'ಖರೀದಿ ವಿಧಾನಗಳು',
      featuredHarvest: 'ಈ ತಿಂಗಳ ವಿಶೇಷ ಬ್ಯಾಚ್',
      trialPacks: 'ಟ್ರಯಲ್ ಪ್ಯಾಕ್ಸ್',
      freshThisMonth: 'ಈ ತಿಂಗಳ ತಾಜಾ ಬೆಳೆ',
      exportReady: 'ರಫ್ತು ಉತ್ಪನ್ನಗಳು',
      bestsellers: 'ಅತಿ ಹೆಚ್ಚು ಮೆಚ್ಚಿದವು',
      gheeOils: 'ತುಪ್ಪ ಮತ್ತು ಗಾಣದ ಎಣ್ಣೆ',
      spices: 'ನೈಸರ್ಗಿಕ ಮಸಾಲೆಗಳು',
      pickles: 'ಮನೆ ಉಪ್ಪಿನಕಾಯಿ',
      millets: 'ಸಿರಿಧಾನ್ಯಗಳು',
      basket: 'ಬುಟ್ಟಿ',
      home: 'ಮುಖಪುಟ',
      harvests: 'ಅಂಗಡಿ',
    },
    hero: {
      eyebrow: 'ಡಿಸೆಂಬರ್ ಗ್ರಾಮೀಣ ಬೆಳೆ',
      headlinePrefix: 'ಪ್ರಕೃತಿಯೊಂದಿಗೆ ಬೆಳೆಯುವ',
      headlineAccent: 'ಶುದ್ಧ ರುಚಿ.',
      subcopy:
        'ಕೈಯಿಂದ ಕಡೆದ A2 ಬಿಲೋನಾ ಹಸುವಿನ ತುಪ್ಪ, ಗಾಣದ ಕಡಲೆಕಾಯಿ ಎಣ್ಣೆ, ಬಿಸಿಲಿನಲ್ಲಿ ಒಣಗಿಸಿದ ಅರಿಶಿನ ಮತ್ತು ಸಾಂಪ್ರದಾಯಿಕ ಉಪ್ಪಿನಕಾಯಿ—ನೇರವಾಗಿ ಭಾರತೀಯ ರೈತರಿಂದ.',
      primaryCta: 'ಬೆಳೆಗಳನ್ನು ನೋಡಿ',
      secondaryCta: 'ನಮ್ಮ ಹಳ್ಳಿಗಳ ಕಥೆ',
      metricTrace: 'QR ಬ್ಯಾಚ್ ದೃಢೀಕೃತ',
      metricFefo: 'ತಾಜಾತನದ ಭರವಸೆ',
      metricExport: 'ಶುಕ್ರವಾರ ವಿದೇಶಿ ರವಾನೆ',
    },
    sections: {
      shopByCraftEyebrow: 'ಗ್ರಾಮೀಣ ಪರಂಪರೆ',
      shopByCraftTitle: 'ಐದು ಶುದ್ಧ ಗ್ರಾಮೀಣ ಆಹಾರ ವಿಭಾಗಗಳು',
      allCategories: 'ಎಲ್ಲಾ ವಿಭಾಗಗಳು',
      flagshipsEyebrow: 'ಸಣ್ಣ ಬ್ಯಾಚ್ ಶುದ್ಧತೆ',
      flagshipsTitle: 'ಈ ತಿಂಗಳ ತಾಜಾ ಉತ್ಪನ್ನಗಳು',
      startTrial: 'ಟ್ರಯಲ್ ಪ್ಯಾಕ್ಸ್ ನೋಡಿ',
      traceEyebrow: 'ಸಂಪೂರ್ಣ ಪಾರದರ್ಶಕತೆ',
      traceTitle: 'ಪ್ರತಿ ಪ್ಯಾಕ್ ತನ್ನದೇ ಆದ ಬೆಳೆ ಇತಿಹಾಸ ಹೊಂದಿದೆ.',
      traceBody:
        'ಯಾವ ಗ್ರಾಮ, ಬೆಳೆದ ದಿನಾಂಕ, FSSAI ಪರವಾನಗಿ ಮತ್ತು ಅವಧಿ ವಿವರಗಳನ್ನು QR ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ನೋಡಿ.',
      reviewsEyebrow: 'ದೃಢೀಕೃತ ಕುಟುಂಬಗಳು',
      reviewsTitle: 'ಭಾರತ ಮತ್ತು ವಿದೇಶಗಳಲ್ಲಿ ವಿಶ್ವಾಸಾರ್ಹ',
    },
    cart: {
      title: 'ನಿಮ್ಮ ಫಾರ್ಮ್ ಬುಟ್ಟಿ',
      emptyTitle: 'ನಿಮ್ಮ ಬುಟ್ಟಿ ಖಾಲಿಯಾಗಿದೆ',
      emptyBody: 'A2 ತುಪ್ಪ ಅಥವಾ ಶುದ್ಧ ಅರಿಶಿನ ಟ್ರಯಲ್ ಪ್ಯಾಕ್‌ನೊಂದಿಗೆ ಪ್ರಾರಂಭಿಸಿ.',
      emptyCta: 'ಉತ್ಪನ್ನಗಳನ್ನು ನೋಡಿ',
      checkoutCta: 'ಪ್ರೀಪೇಯ್ಡ್ ಚೆಕ್‌ಔಟ್',
      giftLabel: 'ಉಡುಗೊರೆಯಾಗಿ ಕಳುಹಿಸಿ (ಬೆಲೆ ಕಾಣಿಸುವುದಿಲ್ಲ)',
    },
  },
};

// Set to true once full multi-language storefront translations are ready.
const MULTI_LANGUAGE_ENABLED = false;

export function getCopy(locale: SupportedLocale): StorefrontCopy {
  if (!MULTI_LANGUAGE_ENABLED) return TRANSLATIONS.en;
  return TRANSLATIONS[locale] ?? TRANSLATIONS.en;
}
