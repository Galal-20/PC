"use strict";

// -----------------------------------------------------------------
// 2. INITIAL STATE & PRE-POPULATED HSE DATA
// -----------------------------------------------------------------
const state = {
    lang: 'ar',
    theme: 'light',
    isAdmin: false,
    currentRoute: 'public', // 'public' | 'admin'
    activeAdminTab: 'archive',
    companyLogo: localStorage.getItem('corc_company_logo') || 'logo.jpeg',
    selectedFolderId: 'f-policies',
    expandedFolders: new Set(['f-policies', 'f-fire', 'f-ptw']),
    folders: [
        { id: 'f-policies', parentId: null, nameAr: 'سياسات وأدلة السلامة العامة', nameEn: 'General HSE Policies & Manuals' },
        { id: 'f-fire', parentId: null, nameAr: 'مكافحة الحرائق وخطط الطوارئ', nameEn: 'Firefighting & Emergency Plans' },
        { id: 'f-fire-drills', parentId: 'f-fire', nameAr: 'تقارير المناورات الوهمية', nameEn: 'Emergency Drill Reports' },
        { id: 'f-ptw', parentId: null, nameAr: 'نظام تصاريح العمل الآمن (PTW)', nameEn: 'Permit to Work System (PTW)' },
        { id: 'f-msds', parentId: null, nameAr: 'نشرات سلامة المواد الكيميائية (MSDS)', nameEn: 'Material Safety Data Sheets (MSDS)' },
        { id: 'f-traffic', parentId: null, nameAr: 'السلامة المرورية والقيادة الآمنة', nameEn: 'Traffic Safety & Safe Driving' }
    ],
    files: [
        {
            id: 'doc-1',
            folderId: 'f-policies',
            name: 'دليل سياسة السلامة والصحة المهنية - CORC.txt',
            type: 'text/plain',
            size: '14 KB',
            date: '2026-02-15',
            content: `شركة القاهرة لتكرير البترول (CORC)\nالإدارة العامة للسلامة والصحة المهنية وحماية البيئة\n====================================================\n\n1. الرؤية والالتزام:\nتلتزم الإدارة العليا وجميع العاملين بشركة القاهرة لتكرير البترول بتطبيق أعلى معايير السلامة والصحة المهنية وحماية البيئة لمنع الإصابات والأمراض المهنية والحفاظ على سلامة الوحدات الإنتاجية.\n\n2. القواعد الذهبية للسلامة:\n- الالتزام الكامل بارتداء مهمات الوقاية الشخصية (PPE) داخل الوحدات الإنتاجية.\n- عدم بدء أي عمل صيانة أو تشغيل بدون استخراج تصريح عمل معتمد (PTW).\n- الإبلاغ الفوري عن أي ظروف غير آمنة أو حوادث وشيكة (Near Miss).\n- الالتزام بالسرعات المقررة وقواعد القيادة الآمنة داخل وخارج الشركة.`
        },
        {
            id: 'doc-2',
            folderId: 'f-fire',
            name: 'خطة الطوارئ والإخلاء لوحدات التكرير.txt',
            type: 'text/plain',
            size: '22 KB',
            date: '2026-03-10',
            content: `خطة الاستجابة للطوارئ ومكافحة الحرائق - معامل مسطرد\n----------------------------------------------------\n• رقم طوارئ الإطفاء الداخلي: 111 / 222\n• نقاط التجمع الآمنة (Assembly Points): محددة باللوحات الإرشادية الخضراء عند البوابات الرئيسية.\n• عند سماع سارينة الإنذار المستمرة: يجب إيقاف الأعمال الساخنة فوراً، غلق المحابس الرئيسية طبقاً لتعليمات التشغيل، والتوجه بهدوء إلى أقرب نقطة تجمع.`
        },
        {
            id: 'doc-3',
            folderId: 'f-fire-drills',
            name: 'تقرير مناورة الإطفاء والتبريد الكبرى - وحدة M2.txt',
            type: 'text/plain',
            size: '18 KB',
            date: '2026-04-02',
            content: `تقرير تنفيذ تجربة طوارئ ومكافحة حريق\nالموقع: منطقة المستودعات والوحدات الإنتاجية\nالمشاركون: قطاع السلامة والصحة المهنية - فرق الإطفاء - العمليات\nالنتائج: تم الوصول لموقع البلاغ في زمن قياسي (دقيقتان) وتشغيل مدافع المياه والفوم بكفاءة 100%.`
        },
        {
            id: 'doc-4',
            folderId: 'f-ptw',
            name: 'إجراءات استخراج تصاريح العمل الساخن (Hot Work).txt',
            type: 'text/plain',
            size: '19 KB',
            date: '2026-01-20',
            content: `ضوابط تصاريح العمل الساخن (لحام / قطع / تجليخ):\n1. إجراء قياس نسبة الغازات القابلة للاشتعال (LEL = 0%) ونسبة الأكسجين (19.5% - 23.5%).\n2. توفير طفايات حريق مناسبة ومراقب حريق (Fire Watch) طوال فترة العمل.\n3. تغطية بالوعات الصرف القريبة ببطانيات مقاومة للحريق.`
        },
        {
            id: 'doc-5',
            folderId: 'f-traffic',
            name: 'ميثاق القيادة الآمنة لأسطول نقل العاملين.txt',
            type: 'text/plain',
            size: '15 KB',
            date: '2026-08-06',
            content: `حملة القيادة الآمنة - شركة القاهرة لتكرير البترول\n- الفحص الفني اليومي للإطارات والمكابح وأحزمة الأمان قبل التحرك.\n- الالتزام التام بعدم استخدام الهاتف المحمول أثناء القيادة.\n- الالتزام بالسرعات القانونية على الطرق السريعة وداخل نطاق المعمل.`
        }
    ],
    news: [
        {
            id: 'news-1',
            date: '2026-08-06',
            categoryAr: 'حملات التوعية',
            categoryEn: 'Awareness Campaign',
            titleAr: 'انطلاق فعاليات حملة "القيادة الآمنة" لقطاع النقل والعاملين بالشركة',
            titleEn: 'Launch of "Drive Safely" Campaign for CORC Fleet & Personnel',
            descAr: 'نظمت الإدارة العامة للسلامة والصحة المهنية بشركة القاهرة لتكرير البترول اصطفافاً موسعاً وندوة توعوية لسائقي أتوبيسات نقل العاملين تحت شعار "القيادة الآمنة - Drive Safely"، بحضور قيادات السلامة والعمليات للتأكيد على الالتزام بقواعد المرور والفحص الدوري للمركبات حفاظاً على سلامة جميع العاملين.',
            descEn: 'The General Department of Occupational Health & Safety at Cairo Oil Refining Company organized an extensive safety briefing and fleet lineup for employee transport drivers under the slogan "Drive Safely", emphasizing strict adherence to road safety regulations and pre-trip vehicle inspections.',
            mainImg: '3.jpg',
            extraImgs: ['١.jpg', 'logo.jpeg']
        },
        {
            id: 'news-2',
            date: '2026-09-14',
            categoryAr: 'مناورات الطوارئ',
            categoryEn: 'Emergency Drills',
            titleAr: 'تنفيذ مناورة مكافحة الحرائق والتعامل مع الطوارئ بأحدث سيارات الإطفاء M2',
            titleEn: 'Execution of Major Firefighting & Emergency Response Drill with Unit M2',
            descAr: 'في إطار خطة رفع الكفاءة والجاهزية القصوى، نفذت فرق الإطفاء والطوارئ بالإدارة العامة للسلامة والصحة المهنية مناورة ميدانية شاملة لمكافحة الحرائق وتبريد الخزانات باستخدام أحدث سيارات الإطفاء المجهزة، وبمشاركة فعالة من أطقم العمليات والمهندسين.',
            descEn: 'As part of CORC’s continuous readiness plan, the HSE firefighting and emergency response teams executed a comprehensive field drill utilizing state-of-the-art fire truck M2, demonstrating rapid response, hose deployment, and coordinated emergency containment.',
            mainImg: '١.jpg',
            extraImgs: ['3.jpg', 'logo.jpeg']
        }
    ]
};

// --- Reporting feature (managers registry, submitted reports, email settings) ---
state.managers = [];     // [{id, name, phone, email, location}]  (يظهروا في الأدمن فقط)
state.reports = [];      // تُحمَّل من السحابة عند دخول الأدمن فقط
state.reportType = 'observation';
state.emailCfg = { serviceId: '', templateId: '', publicKey: '', senderName: '' };
