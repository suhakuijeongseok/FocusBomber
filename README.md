# Focus Bomber

지정한 사이트의 하루 누적 사용시간이나 접속 횟수가 제한을 넘으면, 폭격기가 나타나 현재 페이지의 실제 DOM 텍스트와 상호작용 요소를 폭격 애니메이션으로 날려버리는 Chrome/Edge 확장 프로그램입니다.

> Android 앱 MVP도 개발 중입니다. 설치 앱별 사용시간 제한과 폭격 차단 오버레이 구현은 [`android/`](android/)에서 확인할 수 있습니다.

확장 프로그램 UI는 설정에서 자동, 한국어, 영어 또는 루마니아어를 선택할 수 있습니다. 자동 모드에서는 브라우저 언어를 따릅니다.

## 설치 방법

### 방법 1. Chrome 웹스토어에서 설치

[**Focus Bomber 설치하기**](https://chromewebstore.google.com/detail/focus-bomber/opghmghlndghdohadhakgnppflbjikej?hl=ko&utm_source=ext_sidebar)

링크를 클릭한 뒤 Chrome에 확장 프로그램을 추가합니다.

### 방법 2. GitHub에서 직접 설치

1. GitHub 저장소에서 프로젝트 파일을 다운로드한 뒤 압축을 해제합니다.
2. Chrome 주소창에 `chrome://extensions`를 입력해 접속합니다.
   - Edge를 사용하는 경우 `edge://extensions`에 접속합니다.
3. **개발자 모드**를 활성화합니다.
4. **압축해제된 확장 프로그램을 로드합니다** 버튼을 클릭합니다.
5. 다운로드한 프로젝트에서 `FocusBomber` 폴더를 선택합니다.

## 사용 방법

### 1. 사이트와 제한 설정

1. 제한할 사이트를 연 뒤 툴바의 **Focus Bomber** 아이콘을 누릅니다.
2. **시간 제한**, **횟수 제한**, **항상 차단** 중 하나를 선택하고 한도를 입력합니다.
3. **폭격 제한 설정**을 누르고, 처음 등록하는 사이트라면 해당 도메인에 대한 접근 요청을 허용합니다.

![사이트 주소와 하루 제한시간을 입력하는 Focus Bomber 설정 화면](store-assets/focus-bomber-settings-1280x800.png)

권한은 등록한 도메인에 대해서만 요청합니다. 규칙을 비활성화하거나 삭제하면 해당 도메인의 권한도 함께 제거됩니다.

### 2. 집중 시간 사용

시간 제한은 등록한 사이트를 활성 탭에서 보고 있을 때만 누적됩니다. 횟수 제한은 새 탭에서 사이트에 진입할 때 1회 증가하며, 같은 탭의 새로고침과 사이트 내부 이동은 중복 계산하지 않습니다. 현재 탭에서 규칙을 저장하면 제한 감시가 즉시 시작되며 일반적으로 새로고침할 필요가 없습니다.

설정 목록에서는 다음 작업을 할 수 있습니다.

- 사이트 이름을 눌러 제한 종류와 한도 변경
- 스위치로 규칙 활성화 또는 비활성화
- **시험·닫기**로 현재 탭에서 폭격 연출 확인
- **×**로 규칙 삭제
- **오늘 기록 초기화**로 당일 사용시간, 접속 횟수와 차단 상태 초기화

### 3. 제한 초과

설정한 시간이나 접속 횟수를 넘으면 5대의 전투기가 편대를 이루어 페이지 요소를 폭격합니다. 각 전투기는 서로 다른 폭격선을 담당하며, 편대 전체가 최대 200개의 요소를 직접 정리합니다. 연출이 끝나면 탭이 자동으로 닫힙니다.

![제한시간 초과 후 페이지를 정리하는 전투기 편대](store-assets/focus-bomber-raid-1280x800.png)

> [!WARNING]
> 폭격이 시작되면 저장하지 않은 입력 내용이 사라질 수 있습니다. **시험·닫기**를 사용할 때도 필요한 작업을 먼저 저장하세요.

닫힌 탭을 복구하거나 페이지를 새로고침해도 당일 제한 초과 상태는 유지됩니다. 다시 이용하려면 팝업에서 **오늘 기록 초기화**를 실행하세요. 브라우저 내부 페이지처럼 확장 프로그램 스크립트 실행이 금지된 주소는 제한 대상에서 제외됩니다.

## 구현 참고자료

- [MDN `Element.animate()`](https://developer.mozilla.org/en-US/docs/Web/API/Element/animate): DOM 요소별 키프레임 애니메이션
- [Chrome `tabs` API](https://developer.chrome.com/docs/extensions/reference/api/tabs): 완료된 탭 종료
- [OpenGameArt pixel explosion reference](https://opengameart.org/content/explosion-animations): 각진 화염·파편·연기 단계의 시각적 참고

픽셀 폭발 레퍼런스의 그래픽 파일은 복제하지 않았으며, 폭발 효과는 CSS와 DOM으로 새로 제작했습니다.

## 항공기 스프라이트 크레딧

편대 전투기에는 제공된 Aircraft Sprites 팩의 `FA-28 out.PNG`를 투명 배경으로 가공해 사용했습니다.

- Original aircraft artwork: **Mark Simpson (Prinz Eugn), 2001–2008**
- 제작자 요청 조건: 사용 사실을 제작자에게 알리고 크레딧을 포함해야 합니다.
- 제공된 연락처: `prinz_eugn@hotmail.com`

폭발·폭탄·파편 효과는 기존과 동일하게 CSS와 DOM으로 자체 제작되었습니다.

## 사운드 크레딧

사용자가 제공한 다음 효과음을 확장 프로그램의 오프스크린 오디오 문서에서 재생합니다.

- Aircraft: `scottishperson-sound-effect-ww2-fighter-plane-takeoff-333260.mp3`
- Explosions: `dragon-studio-explosion-sound-effect-425455.mp3`
- Explosions / final explosion: `dragon-studio-loud-explosion-425457.mp3`

효과음 출처 표기:

- [Sound Effect - WW2 Fighter Plane Takeoff — ScottishPerson / Pixabay](https://pixabay.com/sound-effects/film-special-effects-sound-effect-ww2-fighter-plane-takeoff-333260/)
- [Explosion Sound Effect — DRAGON-STUDIO / Pixabay](https://pixabay.com/sound-effects/film-special-effects-explosion-sound-effect-425455/)
- [Loud Explosion — DRAGON-STUDIO / Pixabay](https://pixabay.com/sound-effects/film-special-effects-loud-explosion-425457/)
- [Pixabay Content License](https://pixabay.com/service/license-summary/)

세 음원은 Pixabay Content License에 따라 확장 프로그램의 시청각 효과 구성요소로 사용합니다. 음원 파일을 독립 상품이나 원본 상태로 재배포하지 않습니다.

## 개인정보 보호

Focus Bomber는 설정한 사이트, 제한 유형과 한도, 당일 사용시간·접속 횟수 및 차단 상태를 `chrome.storage.local`에만 저장합니다. 별도의 서버로 전송하지 않으며 광고, 분석 및 추적 SDK를 사용하지 않습니다. 자세한 내용은 [PRIVACY.md](PRIVACY.md)를 확인하세요.

## Chrome 웹스토어 배포

제출 문안과 권한 설명은 [STORE_LISTING.md](STORE_LISTING.md)에 정리되어 있습니다. 배포 ZIP은 PowerShell에서 다음 명령으로 생성합니다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\tools\package-release.ps1
```

개인정보처리방침 웹페이지 원본은 `docs/privacy.html`, 웹스토어용 1280×800 이미지는 `store-assets/`에 있습니다.
