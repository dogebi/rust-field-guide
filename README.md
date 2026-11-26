# Rust 필드 가이드

The Rust Programming Language(공식 책)를 **읽는 순서 그대로 89개 단위로 쪼개**
진도를 남기고, 소유권 규칙을 단계별로 실험하고, 12문항으로 자가 점검하는
싱글 파일 학습 도구입니다.

- 라이브: https://dogebi.github.io/rust-field-guide/
- 소스: https://github.com/dogebi/rust-field-guide
- 산출물: `index.html` (단일 파일, 의존성 0, 런타임 네트워크 요청 0)

## 무엇을 분석했나

`doc.rust-lang.org/book`의 `print.html`(전체 1.8 MB)과 `toc.html`(실제 목차)을
받아 구조를 추출했습니다.

| 항목 | 값 |
| --- | --- |
| 페이지(단위) | 111 (표지 제외 110, 그중 학습 단위 89) |
| 장·부록 | 22 |
| 산문 단어 | 169,153 |
| 코드 줄 | 페이지별로 측정 |
| 예상 학습 시간 | 44.6시간 (산문 220wpm + 코드 분당 6줄) |

책 본문은 저장하지 않습니다. 목차·페이지 수·분량만 측정하고, 각 단위는 공식
페이지로 링크합니다.

## 구성

```
tools/fetch_book.py   # 책 구조 수집 → data/book.json (네트워크 1회)
tools/build.py        # data + src/* + data/i18n/* → index.html (단일 파일)
tools/deploy_pages.py # index.html → dogebi.github.io/rust-field-guide/
src/template.html     # 마크업 (플레이스홀더, data-i18n 키)
src/style.css         # 라이트/다크 테마, 외부 폰트/이미지 없음
src/app.js            # 진도·계획·소유권 랩·퀴즈 + 언어 전환 (프레임워크 없음)
data/book.json        # 111페이지 구조 + 분량
data/i18n/{ko,en,zh,ja}.json  # UI 문구 · 소유권 랩 8개 · 퀴즈 12문항
index.html            # 빌드 산출물 (커밋됨, Pages가 이 파일을 서빙)
```

## 기능

- **진도 추적** — 89개 단위 체크, 장별 진행 막대, 전체 %, 남은 시간, 완료 예상일.
  상태는 `localStorage`에만 저장되고 서버로 전송되지 않습니다.
- **오늘의 학습** — 하루 분량(10~120분)을 정하면 남은 단위를 순서대로 채워
  보여줍니다. 체크하면 목록이 즉시 다시 계산됩니다.
- **소유권 랩** — 이동·clone·Copy·공유 대여·가변 충돌·NLL·슬라이스·함수 인자
  8개 시나리오를 1~4단계로 추적합니다. 단계마다 코드 줄, 변수 상태 태그,
  rustc 형식의 오류 메시지가 바뀝니다.
- **자가 점검** — 12문항, 즉시 채점과 해설. 오답도 기록만 남깁니다.
- **검색** — ` / ` 키로 목차 검색.

## 언어

한국어가 기본이고 머리줄의 `KO / EN / 中文 / 日本語`로 전환합니다. 첫 방문은
`navigator.language`, 선택은 `localStorage`(`rfg.lang`)에 저장되며 `<html lang>`은
ko / en / zh-Hans / ja로 바뀝니다. 제목·설명·계기 숫자·소유권 랩 해설·퀴즈 12문항의
문항/보기/해설까지 함께 번역되고, 장·절 제목은 원서 그대로 영어입니다.

번역 원본은 `data/i18n/{ko,en,zh,ja}.json`이며 `tools/build.py`가 아래를 검사한 뒤
인라인합니다. 하나라도 어긋나면 `index.html`을 쓰지 않습니다.

- 로케일별 키 집합·lab 시나리오 8개·steps 수·vars 수·quiz 12문항·보기 4개·정답 인덱스 일치
- Rust 코드 블록과 rustc 오류 문구는 원문 그대로인지 대조
- 비한국어 로케일에 한글이 남아 있지 않은지

## 빌드

```bash
python3 tools/fetch_book.py     # 최초 1회 (또는 --offline 으로 캐시 사용)
python3 tools/build.py          # index.html 생성
```

`tools/build.py`는 CSS/JS/데이터를 인라인하고, 남은 플레이스홀더가 있으면
실패합니다. 결과는 파일 하나이므로 `file://`로 열어도 그대로 동작합니다.

## 배포

```bash
python3 tools/deploy_pages.py           # hub 저장소에 커밋 (GitHub API)
python3 tools/deploy_pages.py --dry-run # 무엇이 바뀌는지 확인
```

`dogebi/dogebi.github.io`의 `master` 브랜치 `rust-field-guide/` 아래에
`index.html`을 커밋합니다. 168 MB짜리 허브 저장소를 클론하지 않도록 Git
데이터 API(blob → tree → commit → ref)로 올립니다.

## 설계 메모

- **단일 HTML**: 서버·번들러·CDN 없이 배포와 오프라인 열람이 모두 되도록.
- **라이트/다크 테마, 그림자·그라디언트 없음**: 종이 느낌의 배경과 괘선, 세리프 제목.
  첫 방문은 시스템 설정을 따르고, 머리줄의 `다크/라이트` 버튼으로 바꾸면 `localStorage`에 저장됩니다.
- **네 스킬 기준 적용**: 강조색은 산화철 주황 하나, 모서리 반경·본문 크기·모션은 토큰으로만 지정,
  CJK 라벨에는 대문자 변환과 넓은 자간을 쓰지 않고(한글·한자에는 효과가 없고 글자만 벌어짐),
  모노 글꼴은 코드와 분량 표기에만 씁니다.
- **데이터 우선**: 목차는 toc.html에서, 분량은 print.html에서 계산합니다.
  책이 개정되면 `fetch_book.py`만 다시 돌리면 됩니다.
- **진도는 로컬**: 계정도 DB도 없습니다. 기기 간 동기화는 지원하지 않습니다.

## 한계

- 분량 추정은 휴리스틱입니다(산문 220wpm, 코드 6줄/분). 실제 소요 시간은
  사람마다 다릅니다.
- 단위는 책의 페이지 경계를 그대로 씁니다. 92분짜리 장(2장)은 하루에 다
  들어갑니다. 쪼개고 싶다면 `data/book.json`을 편집하세요.
- 장·절 제목은 원서 그대로 영어입니다. UI 문구와 해설만 네 언어로 번역됩니다.
- 이 도구는 책을 대체하지 않습니다. 본문은 항상 공식 페이지에서 읽으세요.

## 라이선스

이 저장소의 코드는 MIT. *The Rust Programming Language*는 MIT OR Apache-2.0이며
본문을 재배포하지 않습니다.
