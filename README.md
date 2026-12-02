# VEX-9 보스전

턴제 메뉴 + 박스 안 탄막 회피 방식의 오리지널 보스전 게임 (HTML5 Canvas, 의존성 없음).

## 플레이
- 웹: https://rladnwlsqkqh.github.io/boss-fight-game/
- 로컬: `docs/index.html`을 브라우저로 열기

## 조작
| 키 | 동작 |
|---|---|
| 방향키 / WASD | 이동 (파란 코어일 때 ↑ = 점프) |
| Z / Enter | 확인 |
| X / Shift | 취소, 회피 중 누르고 있으면 천천히 이동 |

모바일에서는 화면 아래 터치 패드가 나와요.

## 게임 규칙
- **공격**: 움직이는 막대가 가운데에 올 때 Z → 데미지가 커짐
- **대화 → 말 걸기** 3번 후 **놓아주기** → 평화 엔딩
- 보스 HP 절반 이하 → 과부하 모드 (빨라지고 패턴 조합)
- 맞으면 **과열** 상태: HP가 조금씩 더 깎임 (과열로는 죽지 않음, 아이템으로 해제)

## 앱으로 빌드 (Capacitor)
```bash
npm install
npx cap add android      # iOS: npx cap add ios (macOS + Xcode 필요)
npm run android          # Android Studio가 열리면 Build > Build APK / Generate Signed Bundle
```
웹 코드(`docs/`)를 고친 뒤에는 `npx cap sync`를 다시 실행하세요.
