const UR = [
  [/cannot do this/, 'میں ابھی یہ کام نہیں کر سکتا۔ دوسرے لفظوں میں بولیں۔'],
  [/Missing or unclear/, 'کوئی تفصیل رہ گئی ہے۔ پوری بات دوبارہ بولیں۔'],
  [/Customer (.*) not found\. Add/, 'گاہک $1 نہیں ملا۔ پہلے اسے شامل کریں۔'],
  [/Unclear audio|^Please repeat/, 'آواز صاف نہیں۔ دوبارہ بولیں۔'],
  [/Voice service/, 'آواز کی سروس بند ہے۔ کچھ دیر بعد کوشش کریں۔'],
  [/Only Rs\. (\d+)/, 'صرف Rs. $1 باقی ہے'], [/Nothing is pending/, 'کوئی رقم باقی نہیں'],
  [/Discount is more/, 'رعایت باقی رقم سے زیادہ ہے'], [/No sales/, 'اس مہینے کوئی فروخت نہیں'],
  [/Invalid phone/, 'فون نمبر غلط ہے'], [/Wrong or expired/, 'کوڈ غلط یا پرانا ہے'], [/^Expired/, 'وقت ختم ہو گیا'],
  [/Choose a customer/, 'گاہک چنیں'], [/Already/, 'پہلے ہی ہو چکا ہے'], [/went wrong|Try again|Login/, 'مسئلہ ہوا۔ دوبارہ کوشش کریں۔'],
  [/^Invoice #(\d+): Rs\. (\d+)/, 'نیا بل #$1: Rs. $2'], [/^Payment received: Rs\. (\d+)/, 'ادائیگی ملی: Rs. $1'],
  [/^Reminder: Rs\. (\d+)/, 'یاد دہانی: Rs. $1 باقی ہے'], [/^Discount Rs\. (\d+).*#(\d+)/, 'بل #$2 پر Rs. $1 رعایت'],
  [/^listening$/, '👂 سن رہا ہوں'], [/^understanding$|^received$/, '⚙️ سمجھ رہا ہوں'], [/^ready( to confirm)?$/, '❓ تصدیق کریں'],
  [/^confirmed$/, '⏳'], [/^done$/, '✅ ہو گیا'], [/^failed$/, '⚠️ نہیں ہوا'], [/^cancelled$/, '❌ منسوخ']
];
const tr = text => {
  const hit = UR.find(([re]) => re.test(text));
  return hit ? String(text).match(hit[0])[0].replace(hit[0], hit[1]) : text;
};

