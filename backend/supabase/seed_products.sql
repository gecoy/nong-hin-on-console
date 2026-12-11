-- สินค้าตัวอย่างสำหรับทดสอบหน้า "สินค้า" และเครื่องมือ search_products ของบอท
-- รันใน Supabase > SQL Editor ได้หลายครั้ง (สินค้าที่มีอยู่แล้วจะไม่ถูกเขียนทับ)
-- ไม่มีราคาและสต๊อก · แก้หรือปิดสินค้าได้ที่หน้าสินค้าในเว็บ

insert into public.settings (key, value)
values
  ('sales-product:88979eb4-3a31-5c01-bf6f-0137c86f2bfd', '{"id": "88979eb4-3a31-5c01-bf6f-0137c86f2bfd", "name": "แกรนิตดำ Absolute Black", "category": "หินแกรนิต", "description": "สีดำเรียบ ผิวขัดเงาหรือผิวด้าน แผ่นปูพื้น 30×60, 60×60 ซม. หนา 2 ซม. และแผ่นใหญ่สำหรับตัดท็อปเคาน์เตอร์ ใช้ได้ทั้งภายในและภายนอก", "enabled": true}'::jsonb),
  ('sales-product:ef863668-03b1-5e81-9d3a-3290c1ee4481', '{"id": "ef863668-03b1-5e81-9d3a-3290c1ee4481", "name": "แกรนิตเทา G603", "category": "หินแกรนิต", "description": "สีเทาอ่อนลายจุด ผิวขัดเงา ผิวพ่นไฟ หรือผิวพ่นทราย นิยมปูทางเดิน ลานจอดรถ และพื้นภายนอก แผ่น 30×60, 60×60 ซม.", "enabled": true}'::jsonb),
  ('sales-product:25ad8d20-38ec-527c-926d-866facd10119', '{"id": "25ad8d20-38ec-527c-926d-866facd10119", "name": "แกรนิตแดง Imperial Red", "category": "หินแกรนิต", "description": "สีแดงอมชมพูลายจุด ผิวขัดเงา ใช้ปูพื้น ผนัง บันได และงานตกแต่งหน้าอาคาร", "enabled": true}'::jsonb),
  ('sales-product:6823e436-1541-53d1-a016-d2788fc044b8', '{"id": "6823e436-1541-53d1-a016-d2788fc044b8", "name": "แกรนิตเขียว Verde Ubatuba", "category": "หินแกรนิต", "description": "สีเขียวเข้มเกือบดำ ประกายทอง ผิวขัดเงา นิยมทำท็อปครัวและท็อปห้องน้ำ", "enabled": true}'::jsonb),
  ('sales-product:b6098a4c-c692-5f24-9963-1edacb813b08', '{"id": "b6098a4c-c692-5f24-9963-1edacb813b08", "name": "หินอ่อนขาว Carrara", "category": "หินอ่อน", "description": "สีขาวลายเทาบาง ผิวขัดเงาหรือผิวด้าน ใช้ปูพื้นและผนังภายใน ห้องน้ำ ท็อปโต๊ะ แผ่น 60×60, 60×120 ซม. และแผ่นใหญ่", "enabled": true}'::jsonb),
  ('sales-product:4bfe639c-eb8a-5a46-81d7-7591a783b3b7', '{"id": "4bfe639c-eb8a-5a46-81d7-7591a783b3b7", "name": "หินอ่อนครีม Crema Marfil", "category": "หินอ่อน", "description": "สีครีมเบจ ลายอ่อน ผิวขัดเงา ใช้ปูพื้นและผนังภายใน ล็อบบี้ และงานตกแต่งโทนอบอุ่น", "enabled": true}'::jsonb),
  ('sales-product:371c0c3b-4972-5356-91f7-2346ac0f5897', '{"id": "371c0c3b-4972-5356-91f7-2346ac0f5897", "name": "หินอ่อนดำ Nero Marquina", "category": "หินอ่อน", "description": "สีดำลายขาวคม ผิวขัดเงา ใช้ผนังตกแต่ง ท็อปโต๊ะ และงานตกแต่งภายใน", "enabled": true}'::jsonb),
  ('sales-product:de716a5a-e3c8-55dd-ad15-4cb05326cc3c', '{"id": "de716a5a-e3c8-55dd-ad15-4cb05326cc3c", "name": "ท็อปเคาน์เตอร์ สั่งตัดตามแบบ", "category": "งานสั่งตัด", "description": "ตัดและเจียขอบท็อปครัว ท็อปห้องน้ำ และท็อปโต๊ะจากแกรนิตหรือหินอ่อนตามแบบหรือขนาดหน้างาน ฝ่ายขายนัดวัดหน้างานและแจ้งรายละเอียดเอง", "enabled": true}'::jsonb),
  ('sales-product:ced6a113-96cc-5b35-879a-9025d5802e6d', '{"id": "ced6a113-96cc-5b35-879a-9025d5802e6d", "name": "บันไดหิน ลูกตั้งลูกนอน", "category": "งานสั่งตัด", "description": "ตัดลูกตั้งลูกนอนและชานพักบันไดตามขนาดหน้างาน ทำขอบกันลื่นได้ เลือกได้ทั้งแกรนิตและหินอ่อน", "enabled": true}'::jsonb),
  ('sales-product:b3664cf3-2c65-56e3-b193-891224eb48e3', '{"id": "b3664cf3-2c65-56e3-b193-891224eb48e3", "name": "หินอ่อนเขียว Verde Guatemala", "category": "หินอ่อน", "description": "สีเขียวเข้มลายขาว ผิวขัดเงา ใช้งานตกแต่งภายใน", "enabled": false}'::jsonb)
on conflict (key) do nothing;

-- ลบสินค้าตัวอย่างชุดนี้ทั้งหมด (ถ้าต้องการ) ให้รันบรรทัดล่างนี้แยก:
-- delete from public.settings where key in ('sales-product:88979eb4-3a31-5c01-bf6f-0137c86f2bfd', 'sales-product:ef863668-03b1-5e81-9d3a-3290c1ee4481', 'sales-product:25ad8d20-38ec-527c-926d-866facd10119', 'sales-product:6823e436-1541-53d1-a016-d2788fc044b8', 'sales-product:b6098a4c-c692-5f24-9963-1edacb813b08', 'sales-product:4bfe639c-eb8a-5a46-81d7-7591a783b3b7', 'sales-product:371c0c3b-4972-5356-91f7-2346ac0f5897', 'sales-product:de716a5a-e3c8-55dd-ad15-4cb05326cc3c', 'sales-product:ced6a113-96cc-5b35-879a-9025d5802e6d', 'sales-product:b3664cf3-2c65-56e3-b193-891224eb48e3');
