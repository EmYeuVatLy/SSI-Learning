import { memo } from "react";

export const StudyArtwork = memo(function StudyArtwork() {
  return (
    <svg className="login-art" viewBox="0 0 480 350" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
     <linearGradient id="ssi-study-cap" x2=".9" y2="1"><stop stopColor="#6787b0"/><stop offset=".46" stopColor="#36557c"/><stop offset="1" stopColor="#0e2546"/></linearGradient>
     <linearGradient id="ssi-study-hat" x2="1" y2=".12"><stop stopColor="#0a203e"/><stop offset=".44" stopColor="#36577e"/><stop offset=".82" stopColor="#193353"/><stop offset="1" stopColor="#0d203e"/></linearGradient>
     <linearGradient id="ssi-study-gold" x2="1" y2=".15"><stop stopColor="#ed8c27"/><stop offset=".34" stopColor="#ffdd85"/><stop offset=".68" stopColor="#ffbb43"/><stop offset="1" stopColor="#df771c"/></linearGradient>
     <linearGradient id="ssi-study-scarlet" x2=".6" y2="1"><stop stopColor="#ff5971"/><stop offset=".35" stopColor="#f21e44"/><stop offset="1" stopColor="#b40830"/></linearGradient>
     <linearGradient id="ssi-study-paper" x2="1" y2=".2"><stop stopColor="#e6edfb"/><stop offset=".16" stopColor="#fff"/><stop offset=".56" stopColor="#fcfdff"/><stop offset=".90" stopColor="#e6edf8"/><stop offset="1" stopColor="#c3cee2"/></linearGradient>
     <linearGradient id="ssi-study-edge" x2="0" y2="1"><stop stopColor="#eff4ff"/><stop offset=".55" stopColor="#b6c4da"/><stop offset="1" stopColor="#7f95b7"/></linearGradient>
     <radialGradient id="ssi-study-shade"><stop stopColor="#37496c" stopOpacity=".24"/><stop offset="1" stopColor="#697b9b" stopOpacity="0"/></radialGradient>
     <linearGradient id="ssi-study-orb" x1=".2" y1="0" x2=".8" y2="1"><stop stopColor="#ffeced"/><stop offset=".88" stopColor="#fff8f7"/></linearGradient>
     <path id="ssi-study-star" d="M0 -13Q1 -2 11 0Q1 2 0 13Q-1 2 -11 0Q-1 -2 0 -13"/>
     <g id="ssi-study-page">
      <path d="M240 262Q205 227 76 210L80 237C154 245 193 250 240 282Z" fill="url(#ssi-study-edge)" stroke="#a7bad5"/>
      <path d="M240 278C206 249 163 244 75 233L74 228Q183 233 240 269Z" fill="#f9fcff"/>
      <path d="M240 272C206 243 163 237 75 227L71 220Q173 222 240 262Z" fill="#eef3ff"/>
      <path d="M240 267Q210 232 72 221L104 171Q192 169 240 220Z" fill="#c6d2e8"/>
      <path d="M240 269C201 231 145 226 75 218L112 161C156 161 218 181 240 216Z" fill="#f9fbff" stroke="#cfdbeb"/>
      <path d="M240 270C210 232 157 219 85 211L118 157C167 158 214 171 240 207Z" fill="#c9d5e8" />
      <path d="M240 268C214 228 157 212 91 205L124 152C168 150 219 170 240 203Z" fill="url(#ssi-study-paper)" stroke="#d3deee"/>
      <path d="M240 267C215 228 158 212 91 205" fill="none" stroke="#fff" strokeWidth="3"/>
      <g stroke="#bac9e0" strokeLinecap="round" strokeWidth="3.2" fill="none" opacity=".7">
       <path d="M130 169Q190 173 219 202M124 179Q183 184 215 209M117 190Q161 194 188 205"/>
      </g>
     </g>
    </defs>
    <circle cx="240" cy="170" r="144" fill="url(#ssi-study-orb)"/>
    <circle cx="240" cy="170" r="157" fill="none" stroke="#f8cdd5" strokeDasharray="2 7" strokeLinecap="round"/>
    <ellipse cx="240" cy="315" rx="155" ry="18" fill="url(#ssi-study-shade)"/>
    <path d="M95 117C23 118 12 201 136 227M351 70C426 51 435 115 381 145" stroke="#df91a6" strokeWidth="1.8" strokeDasharray="3 7" fill="none" strokeLinecap="round"/>
    <g className="spark" fill="#ea2649"><use href="#ssi-study-star" transform="translate(106 74) scale(1.2)"/><use href="#ssi-study-star" transform="translate(419 197) scale(.68)"/><circle cx="75" cy="157" r="4"/></g>
    <g className="spark late" fill="#ecac44"><use href="#ssi-study-star" transform="translate(381 137)"/><use href="#ssi-study-star" transform="translate(43 227) scale(.68)"/><circle cx="339" cy="38" r="3.6"/></g>
    <g fill="#597598"><path d="M87 93h10m-5-5v10m302-59h12m-6-6v12" stroke="#6783a7" strokeWidth="2.5" strokeLinecap="round"/><circle cx="398" cy="250" r="4"/><circle cx="145" cy="39" r="3"/></g>
    <g className="book">
    <path d="M64 225Q58 234 68 241C129 257 192 258 222 286Q240 299 258 286C288 258 351 257 412 241Q422 234 416 225L352 177H129Z" fill="#96132e"/>
    <path d="M64 225L111 165C161 153 206 180 240 218C274 180 319 153 369 165L416 225Q420 231 412 234C351 251 288 251 258 280Q240 293 222 280C192 251 129 251 68 234Q60 231 64 225Z" fill="url(#ssi-study-scarlet)"/>
    <use href="#ssi-study-page"/><use href="#ssi-study-page" transform="translate(480 0) scale(-1 1)"/>
    <path d="M145 230L168 235L157 272L147 260L132 265Z" fill="url(#ssi-study-scarlet)"/>
    <path d="M240 206V273" stroke="#b8c5d9" strokeWidth="2"/>
    <ellipse cx="240" cy="200" rx="90" ry="19" fill="url(#ssi-study-shade)"/>
    </g>
    <g className="mortar"><g transform="rotate(-8 240 112)">
     <path d="M177 99H304L300 157Q299 163 293 165C264 154 216 154 187 165Q181 163 180 157Z" fill="url(#ssi-study-hat)"/>
     <path d="M181 149Q240 126 301 149V158Q240 136 181 158Z" fill="url(#ssi-study-scarlet)"/>
     <path d="M131 91L237 53Q241 51 245 54L350 93V102L245 143Q241 145 237 143L130 101Z" fill="#0d2547"/>
     <path d="M131 88Q126 91 132 94L236 135Q240 137 245 135L350 95Q356 92 350 89L245 48Q240 46 235 48Z" fill="url(#ssi-study-cap)" stroke="#4d6688" strokeWidth="1.4"/>
     <path d="M136 88L235 49Q240 47 245 49L342 87" fill="none" stroke="#a7bedb" strokeWidth="1.3"/>
     <path d="M241 94L320 119L322 161" stroke="#101f3c" strokeWidth="6" fill="none" opacity=".35"/>
     <path d="M241 91L317 115Q321 116 321 120V159" fill="none" stroke="#ffbf51" strokeWidth="4.5" strokeLinecap="round"/>
     <ellipse cx="240" cy="92" rx="11" ry="6.2" fill="#102b49"/><ellipse cx="240" cy="89" rx="10" ry="5.8" fill="url(#ssi-study-gold)"/>
     <g className="tassel"><path d="M317 156Q310 175 312 192Q321 197 330 192Q332 175 325 156Z" fill="url(#ssi-study-gold)"/><circle cx="321" cy="154" r="7.8" fill="url(#ssi-study-gold)"/><path d="M316 162H326" stroke="#ad5e1c" strokeWidth="3"/></g>
    </g></g></svg>
  );
});
