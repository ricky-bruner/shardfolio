-- The 20 editions Displate had taken down before edition-sync first ran, most of
-- them Jonna Hyttinen's. The facts are from the Internet Archive's copies of
-- Displate's own pages and list of editions, whose dates and runs agree with
-- every edition we already had. The art is linked from Displate's CDN, where
-- it still is. Makers the copies don't name are from Displate's blog and the
-- artists. Jonna Hyttinen's Displate name (Scandygirl) is left out because that
-- page is gone too. Dates are midnight in Poland, like the rest.
--
-- by_hand: there's no page for the sync to read. Safe to run again.
insert into public.editions
  (displate_id, title, tier, maker_name, maker_nick, licensed, run_size, amount_left, status, released_at, ends_at,
   price_cents, currency, size_code, long_cm, short_cm, image_url, features, photos, page_gone, by_hand)
select
  id, title, tier, maker, nick, licensed, run, 0, 'sold_out',
  released::timestamp at time zone 'Europe/Warsaw', ends::timestamp at time zone 'Europe/Warsaw',
  price, currency,
  case tier when 'ultra' then 'L' else 'M' end, case tier when 'ultra' then 67.5 else 45 end, case tier when 'ultra' then 48 else 32 end,
  'https://cdn.displate.com/static.displate.com/560x784/limited/' || art || '.jpg',
  features,
  -- "1200x1200 2021-04-21/abc" is a size and a picture.
  array(select 'https://cdn.displate.com/static.displate.com/' || replace(p, ' ', '/limited/') || '.jpg'
        from unnest(photos) with ordinality u (p, n) order by n),
  true, true
from (values
  (4591243, 'Tiger Dreams', 'standard', 'Jonna Hyttinen', null, false, 500, '2021-04-29', '2021-05-30', null, null,
   '2021-04-21/53cae2cc2b9c33943ccc70aa05d69dfe_2a168660e0951c91cbed91db4d258008',
   array['Selective gloss on ears & nose', 'Gold varnish on stardust & fur', '3D-printed fur, eyes, whiskers'],
   array['1200x1200 2021-04-21/c6feaf0a6a5fec682bbc186f7869eec5_91b9701e59cb017f20692c32ef8fe1b1', '1200x1200 2021-04-21/78d0b55d19a64062ad9575096d759dd8_518d3e57a9fe3aa5373305241948a566', '1200x1200 2021-04-21/7e4c6fdbe80a9f667982db0b05d3d512_f6214631b86ad563585d32c674921349', '1200x1200 2021-04-21/0c203002624702b1979a88aea492de57_c3b81aec05e8173144b866ebe83da997', '600x600 2021-04-21/ee9df46e60d7cc7fe300157b16b65d5e_46aa59fc5ed346161055c2f8bea9d89a', '600x600 2021-04-21/6d3dc097f9925e6a443942783b650518_eb65423538921d63c6e393df5ea060f1', '600x600 2021-04-21/6192ecbb2f7143cec67b9fbf40109ea8_08b2b254f6a282702fb4cff4c29d93a5', '600x600 2021-04-21/a67b92adc16d81cb911e00972525e737_5d2c497b1195d007d282193d09085744']),
  (4734406, 'Spirit of the Forest', 'standard', 'Jonna Hyttinen', null, false, 500, '2021-06-10', '2021-07-11', null, null,
   '2021-06-02/ef4cb9f3e98861594eb1c04b4b1a444a_31f58840570ce73c5f8d90d36795ac92',
   array['3D-printed fur & antlers', 'Silver ornaments & background', 'Glossy aura around its head', 'Varnish all over spirit portal'],
   array['1200x1200 2021-06-02/e40fa1951c893c4600c8404fc1b6242e_a0904a38b1555dbc77df40ca39b255bd', '1200x1200 2021-06-02/61d1424bd52155856c0d49ef4c7d4578_7a46d0ac6861b8a8fe25b2fe415a873d', '1200x1200 2021-06-02/981d2e96ce45b2e0f8c18c97fed8391f_64de5da23a4efd1648fafbd763a8c42f', '1200x1200 2021-06-02/ccb481bc73d8820fa7c5bfc6e5a026c4_1ebbfb6c2d20f3b4ff69585edc29444c', '600x600 2021-06-02/09c9ae233900c5fad50b3ce8c54d3472_c428047846327176780f389927dcb864', '600x600 2021-06-02/7eb94f9c5b4adae7e453a2bead14c33b_b551aa3707c29c2d16a041bd53b70621', '600x600 2021-06-02/73e296771e7f138d21050c865b5a3554_35951659efd8c4bba3d49b4c1bc5e5f4', '600x600 2021-06-02/3d6e2c1b6a12f87ff4aae1d975005fca_f81787ad9f1c28807621b18095bc56fd']),
  (4991931, 'Kitsune (1 of 3)', 'standard', 'Jonna Hyttinen', null, false, 1000, '2021-09-16', '2021-10-17', null, null,
   '2021-09-08/a8723a95a8ebe592f70be4fa9720bf33_79376a7c882dc5ac72b2f1c2af386549',
   array['3D-printed, glossy fox fur', 'Glossy varnish on the trees', 'Matte patterns on background', 'Sparkling details on its fur'],
   array['1200x1200 2021-09-08/eae12314d41cfa17ea7115031d7073f1_a51c38a41a9ba91b8b9e4b07202b63cf', '1200x1200 2021-09-08/19ee9e3113ecb38a48ee6af96882a9c6_29d941b8893dee8f2f527f5b67f4a5ee', '1200x1200 2021-09-08/f090f837f2c405fc2ad68950d8b00768_acdc5d92c7930252b51bb0dc5c634264', '1200x1200 2021-09-08/b321097a041c2aafe0ae72644576811b_2337ee7bf557af00c289de26d8959c21', '600x600 2021-09-08/01ae5c5eeee1ba8ea613c2ea9ad03ed1_b35b623cd40ad1ac123cd4cc793a18d1', '600x600 2021-09-08/fc324c97794b5c67a47292c3f7494712_3d638863b437b75118eb22f8e14b872b', '600x600 2021-09-08/8df114d64552b60c39c712d3361eb237_f54ebcbb955fb95794960ff6ddb69918', '600x600 2021-09-08/40b3a96573833dea00cafd4d6364bf57_3fd19a6f6138e3de6f8f13cab4a4eace']),
  (4992003, 'Jörmungandr (2 of 3)', 'standard', 'Jonna Hyttinen', null, false, 1000, '2021-10-21', '2021-11-21', null, null,
   '2021-09-08/212f9461020ee803d921d99ba2803041_d7229ab28f4e8df7023829320105cb69',
   array['3D-printed, glossy serpent', 'Glossy smoke trails', 'Glittered details and orb', 'Matte background rings'],
   array['1200x1200 2021-09-08/1f40e15edbed766e1c190feed6cc55ca_3321a57db3e587112358eced75a10a29', '1200x1200 2021-09-08/41586fdbf3d8eec1776122c7bd1aa0af_dc585135670d6b34590fb7433682be4d', '1200x1200 2021-09-08/a1cb52a8621d2f71313ebfe1a384eecf_549ad9b9774f76b0f5cd9327b25c72b4', '1200x1200 2021-09-08/2fa1195fe53c80f7d290900a82a714e4_6a25059cc35cd3e3683f919dfaff8fcf', '600x600 2021-09-08/c5cf8051a7bb543f3f989203df317b43_e7f60caaa93e3f275bf5d827deafa4db', '600x600 2021-09-08/c233bc89d0c2938fbf94fb6ae3a1450c_497fc305ba727e78a1e2874dbb6cf624', '600x600 2021-09-08/e1017fd17c21cdf67c49761018ede22b_264a7e982946d1692b27ccac8656b52f', '600x600 2021-09-08/6ecc478b58dbe87e9f3d166d3ee89068_7d8137c25ed6b4478fe588391a0a791c']),
  (4992065, 'The Phoenix (3 of 3)', 'standard', 'Jonna Hyttinen', null, false, 1000, '2021-11-25', '2021-12-26', null, null,
   '2021-09-08/ed84b0511b7e5de797daa2d25f416582_8094e4f796efc2e898130c3f14324d43',
   array['3D-printed, glossy feathers', 'Glossy flames on background', 'Glittered details on Phoenix', 'Matte background shapes'],
   array['1200x1200 2021-09-08/601d3aac07fa04c67ca690b6ceab7c2f_6e8b640f06edc8319fb01433abc755ce', '1200x1200 2021-09-08/3f4f27f7c46c77501fbb258e9e2058d1_1462dca565c01550808a5a2aa904d92f', '1200x1200 2021-09-08/ab88a7f71836e4c1c183492947eda42d_ea9e879036b840ba931664f7b2309234', '1200x1200 2021-09-08/0b5c51808433d3ef372de2d25b08b76d_a7ee31f142957dde0ea20f04627d0eb9', '600x600 2021-09-08/1b4931b33c58f10d4120e8f413300445_1fd4de54362f4fbae6d41db93b00aa2f', '600x600 2021-09-08/892e561bd95ebfa7926665a9c7bdc128_60325b9adf2fb0241dab3891ec974ec6', '600x600 2021-09-08/2a8e821212ec1af9188eb197bb38a85d_03015f25d29d87f6d264dd95645915f3', '600x600 2021-09-08/42008802c62fb42292d74d8ff26833f5_1644593b335ee2416cb69e8ee494ab2d']),
  (5225550, 'Spirit of the Sea', 'standard', 'Jonna Hyttinen', null, false, 1000, '2021-12-16', '2022-01-16', null, null,
   '2021-12-08/444e88859dd975a23b994f82fafb2576_7cc71605fc70cf58283e69e170fa3cfc',
   array['3D-printed & glossy octopus', 'Metallic gold & blue reflex', 'Silver overprint', 'Textured background'],
   array['1200x1200 2021-12-08/e964769cd74bea72be896105e225ad15_bb8b956ae7a8ea8318d1df4a4dcb5b6a', '1200x1200 2021-12-08/79d9db9b1a89f56118389bb86ca2c87f_c687e6dd056de813aac563daee7e9aa9', '1200x1200 2021-12-08/48d3b7f01d21d69b3c65693ad1d370c9_91205a6cb6645b29a0ce205fac46c2de', '1200x1200 2021-12-08/cdf6c5ab32721e17a9f26c26668859d1_e3bd00d3e050edb2471b2ef3d3917790', '600x600 2021-12-08/22ba0f70e0c09329c5cf9b29659ac778_41e4d3dfcf0223af61faeb87c494fd99', '600x600 2021-12-08/9d702a5b4da60cf7c0db586e2b829ee5_9bfbe67c4ead3ac745b33032fbe87ebd', '600x600 2021-12-08/abcfb2fbf3a267b7788efd9379dc4e1a_6d4ef1c3acd18df540811922d0be26b0', '600x600 2021-12-08/a194a5e5d48c6b30e08d615d7e73c005_5fff944bd151ad02c494407acddc0940']),
  (5254832, 'Eivor Rising', 'standard', 'Assassin''s Creed', null, true, 700, '2021-12-30', '2022-01-30', null, null,
   '2021-12-22/4f8fcd02603410f5efad262aed7a9387_673f6bb359aa31dc0aeea15dd752a684',
   '{}',
   '{}'),
  (5340677, 'Spirit of Fire', 'standard', 'Jonna Hyttinen', null, false, 1000, '2022-02-17', '2022-03-20', null, null,
   '2022-02-09/2ba3d7efe02cd5fe3533066b63f1dac3_d26342fb98961c9296651af69919aa22',
   array['Zhuque is 3D-printed & glossy', 'Matte texture on rocky surface', 'Glossy drips of floating lava', 'Silver varnish on scratches'],
   array['1200x1200 2022-02-09/c426ac8b59cfb09af5beccf8c9583327_490e8f6d0f8ee15ed7057fa7458b21f3', '1200x1200 2022-02-09/cbaf5e46bb7ccd89f430cc0c812d0856_6a33a59067687d7d55449a7401c8f12f', '1200x1200 2022-02-09/2d1d3cd2931a967d99e4a28fdea7ba4a_f4c0a06c619a50f9bbbbc43b68445c5d', '1200x1200 2022-02-09/4a9591c24b4f3a3ae9df46ca64d76214_f39b5c0a0028b4adf5815105b636e874', '600x600 2022-02-09/85905e2cc4934b85e9beb52760e2412b_71fa72af7026202e1f63290f0cc46d26', '600x600 2022-02-09/7bf5cbf22c7a7977972f1e38a1bb49ea_84ce70c32de7810b9285d111025c46b8', '600x600 2022-02-09/bca79673247a67481bcd3c6cecfae379_b49e82e0e4175ffa30b46521490fd45d', '600x600 2022-02-09/90c943f460d9d4aa89550b7b600bc3ef_eb925c7a501826bd5025e1975c3ad058']),
  (5739805, 'Sun and Moon', 'ultra', 'Jonna Hyttinen', null, false, 300, '2022-10-04', '2022-11-06', null, null,
   '2022-09-30/fbbbb20ddaf3cfedfd43f6f6034bfd96_5b87d2844f670b55f40f1e6d9889566b',
   '{}',
   '{}'),
  (5902920, 'False Gods', 'standard', 'Jakub Rozalski', null, false, 700, '2022-12-22', '2023-01-22', null, null,
   '2022-12-14/148a9c2da81df4183b4e1a550731427d_ee4f1f19bb27511f64d859439af4f255',
   '{}',
   '{}'),
  (6398010, 'Dawn Hydra', 'standard', 'Jonna Hyttinen', null, false, 500, '2023-04-27', '2023-05-28', null, null,
   '2023-04-19/11f70f9ac67c84e5742ed5affada0776_899f8cafd11e07fbec86fb85b1d7ee4a',
   '{}',
   '{}'),
  (6398013, 'Dusk Hydra', 'standard', 'Jonna Hyttinen', null, false, 500, '2023-04-27', '2023-05-28', null, null,
   '2023-04-19/f972bcbd6e0aa5c891363408f8e91a7f_57e80a79a7ef986d7295058d73256799',
   '{}',
   '{}'),
  (6648787, 'Kenzo the bakeneko', 'standard', 'Jonna Hyttinen', null, false, 1000, '2023-08-17', '2023-09-17', null, null,
   '2023-08-10/a4066e155f250db389f829f74a75ad7b_f1f38dd81661970ca1a656576a03cd7b',
   '{}',
   '{}'),
  (6797271, 'Black bakeneko', 'standard', 'Jonna Hyttinen', null, false, 1000, '2023-08-17', '2023-09-17', null, null,
   '2023-08-10/b8c1ad3abab0be114f5148e3c4b58062_6dd9398ee2b0f0c3f5c5fc3b19c5c6c0',
   '{}',
   '{}'),
  (6846294, 'Red Kitsune', 'standard', 'Jonna Hyttinen', null, false, 300, '2023-10-05', '2023-11-05', null, null,
   '2023-09-27/09506a5a2f7eb6101eeb43d5050fafe3_8e1ca2f9cac2e78298a2130684d7fe4a',
   '{}',
   '{}'),
  (6846326, 'White Kitsune', 'standard', 'Jonna Hyttinen', null, false, 1000, '2023-10-05', '2023-11-05', null, null,
   '2023-09-27/91614f48216d1cca7f42b4a8cb445716_83de5dcf7b442163bb8aed2f59a2ef1c',
   '{}',
   '{}'),
  (6961892, 'The Wisdom of Thoth', 'standard', 'Jonna Hyttinen', null, false, 700, '2023-12-21', '2024-01-21', null, null,
   '2023-12-13/8c6bbb999709abc0b512fdd4c5339dfc_4745ca28816a8e42d7ca284d1ba408b9',
   '{}',
   '{}'),
  (7047598, 'Tail of the Past', 'standard', 'Jonna Hyttinen', null, false, 500, '2024-01-04', '2024-02-03', null, null,
   '2023-12-27/e143d5cd455cf82b8c550f2d199dc29f_f5bcb89feb1e34c238861bff3df732fb',
   '{}',
   '{}'),
  (7376515, 'Nocturnal Messenger', 'ultra', 'Jonna Hyttinen', null, false, 600, '2024-07-02', '2024-08-03', null, null,
   '2024-06-24/ed7240961425e3924e7a1d614586f4e1_519e89108273735e400c205309344000',
   '{}',
   '{}'),
  (8100738, 'Cerberus', 'ultra', 'Jonna Hyttinen', null, false, 300, '2025-05-06', '2026-05-06', 29900, 'USD',
   '2025-04-28/fe5c1f41e2578ca7a3783faf1b660a02_2fb7ab91997a5907dc36ecfd29ff09b6',
   array['3D-printed Cerberus', '3D-printed Gates of Hades', 'Selective gloss varnish', 'Selective matte varnish', 'Metallic background', 'Glitter finish'],
   array['1200x1200 2025-04-28/a19f53da42c9d682d60ba500d20aef32_69a1d89296f9fc74c9ed17823501b3f1', '1200x1200 2025-04-28/fd59da5fe52ff9980470caeecd57c5b4_1b9f2169013044249ee8f48eea27e621', '1200x1200 2025-04-28/83a62d290a870905914dec01c3f4fae1_e45a083148d988d7ef1f886ab91c5337', '1200x1200 2025-04-28/7f42733f28039cf75e1ce27ae7681352_173aa7a01c0b706880206ed921edad74', '600x600 2025-04-28/3bce65da6176799256f4ade4f9136658_35be4add9c8460e7517bfe6011c366fa', '600x600 2025-04-28/76d9b1c495d2c2abed9fc200ea8ddba7_ba6567a6ec05ba1d36aeff2f929a1830', '600x600 2025-04-28/4c0cf47bd11cccdd1df6f4b0b6d275e5_0d58836d7ae9346c166fd3bd07f298ab', '600x600 2025-04-28/1679627351034fb82df53a0455428294_0d30a64d13e62eca1aea12dc9d2d9869'])
) v (id, title, tier, maker, nick, licensed, run, released, ends, price, currency, art, features, photos)
on conflict (displate_id) do nothing;

delete from public.edition_queue q using public.editions e where e.displate_id = q.displate_id and e.by_hand;
