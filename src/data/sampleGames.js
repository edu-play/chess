export const SAMPLE_GAMES = [
  {
    id: 'opera-game-1858',
    titleTh: 'เกมโอเปร่า (The Opera Game)',
    titleEn: 'The Opera Game',
    white: 'Paul Morphy',
    black: 'Duke of Brunswick & Count Isouard',
    year: 1858,
    result: '1-0',
    eco: 'C41',
    descriptionTh: 'เกมระดับตำนานที่สอนหลักการพัฒนาตัวหมากอย่างรวดเร็ว การควบคุมกลางกระดาน และการเสียสละเพื่อรุกจนด้วยเรือและบิชอป',
    descriptionEn: 'Morphy’s timeless masterpiece demonstrating rapid development, open files, and decisive piece sacrifices culminating in a textbook checkmate.',
    pgn: `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]
[ECO "C41"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    id: 'immortal-game-1851',
    titleTh: 'เกมอมตะ (The Immortal Game)',
    titleEn: 'The Immortal Game',
    white: 'Adolf Anderssen',
    black: 'Lionel Kieseritzky',
    year: 1851,
    result: '1-0',
    eco: 'C33',
    descriptionTh: 'หนึ่งในเกมบุกที่โด่งดังที่สุดในประวัติศาสตร์หมากรุก อันเดอร์สเซนเสียสละบิชอป เรือทั้งสองลำ และควีน เพื่อปิดเกมรุกจนกลางกระดาน',
    descriptionEn: 'One of chess history’s most celebrated romantic attacks: Anderssen sacrifices a bishop, both rooks, and his queen to deliver mate with three minor pieces.',
    pgn: `[Event "London Casual"]
[Site "London ENG"]
[Date "1851.06.21"]
[White "Adolf Anderssen"]
[Black "Lionel Kieseritzky"]
[Result "1-0"]
[ECO "C33"]

1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5
8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8
15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6
21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0`,
  },
  {
    id: 'scholars-mate-counter',
    titleTh: 'รับมือควีนออกเร็ว (Scholar’s Mate Counter)',
    titleEn: 'Scholar’s Mate Defense & Counter-Attack',
    white: 'Club Beginner',
    black: 'Disciplined Defender',
    year: 2024,
    result: '0-1',
    eco: 'C20',
    descriptionTh: 'เกมตัวอย่างสอนวิธีป้องกันการลักไก่รุกจน 4 ตาของฝั่งขาว พร้อมลงโทษการนำควีนออกเร็วด้วยจังหวะพัฒนาและฟอร์กสุดเจ็บ',
    descriptionEn: 'An instructive beginner game showing how to calmly refute an early Qh5 attack and punish White’s exposed queen with development and a crushing knight fork.',
    pgn: `[Event "Instructional Model Game"]
[Site "Bangkok THA"]
[Date "2024.05.12"]
[White "Club Beginner"]
[Black "Disciplined Defender"]
[Result "0-1"]
[ECO "C20"]

1. e4 e5 2. Bc4 Nc6 3. Qh5 g6 4. Qf3 Nf6 5. g4 Nd4 6. Qd3 d5 7. exd5 Bxg4
8. c3 Bf5 9. Qf1 Nc2+ 10. Kd1 Nxa1 11. d3 Nxd5 12. Nf3 Bg7 13. Qe2 O-O
14. Nxe5 Re8 15. d4 Bxb1 0-1`,
  },
  {
    id: 'london-greek-gift',
    titleTh: 'โจมตีคิงไซด์ด้วยลอนดอนซิสเต็ม',
    titleEn: 'Classic London System Attack',
    white: 'London Specialist',
    black: 'Club Defender',
    year: 2023,
    result: '1-0',
    eco: 'D02',
    descriptionTh: 'เกมระดับคลับที่ใช้โครงสร้างลอนดอนซิสเต็ม ปิดจังหวะผิดพลาดของฝั่งดำด้วยการเสียสละบิชอปบน h7 (Greek Gift Sacrifice) จนได้รุกจน',
    descriptionEn: 'A textbook club-level London System game highlighting the danger of allowing Ne5 and Bxh7+, turning a single positional slip into a classic Greek Gift mating attack.',
    pgn: `[Event "Club Championship"]
[Site "Chiang Mai THA"]
[Date "2023.10.08"]
[White "London Specialist"]
[Black "Club Defender"]
[Result "1-0"]
[ECO "D02"]

1. d4 d5 2. Bf4 Nf6 3. e3 e6 4. Nf3 Bd6 5. Bg3 O-O 6. Nbd2 c5 7. c3 Nc6
8. Bd3 b6 9. Ne5 Bb7 10. f4 Qc7 11. O-O Rac8 12. Qf3 Rfd8 13. Bh4 Be7
14. Qh3 h6 15. Rf3 Kf8 16. Rg3 Nxe5 17. fxe5 Ne4 18. Bxe7+ Qxe7 19. Bxe4 dxe4
20. Qg4 Qg5 21. Qh3 Qf5 22. Qh4 g5 23. Qxh6+ Ke7 24. Rxg5 Rh8 25. Rxf5 Rxh6
26. Rf4 1-0`,
  },
];
