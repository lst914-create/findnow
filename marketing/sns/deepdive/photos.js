// 무료 상업용 사진 (Unsplash License). 포스트 JSON의 photos 로 슬라이드별 교체 가능
window.LIB={
 apt_city:'photo-1563261515-5bfbfe4b0173', apt_cranes:'photo-1708242152350-4c34d2ee5a4d', apt_tall:'photo-1725507203512-70287f5f9dbd',
 apt_facade:'photo-1620815093155-abe22c8b67b2', apt_dense:'photo-1620815177178-dcc1be5d02e6', apt_blue:'photo-1620815108023-5ff10e6e1d54',
 dusk:'photo-1602541845181-627d9c7c3a35', dusk2:'photo-1602541845216-c55d454115f7',
 busan_beach:'photo-1638591751482-1a7d27fcea15', busan_bridge:'photo-1702040093537-b8c34eaa0f5c', busan_night:'photo-1599577644020-2d5b3ad2db60', busan_hill:'photo-1762200988583-4344bea4c2eb',
 keys:'photo-1722487631997-cf1e0f92c2c4', keys2:'photo-1744782351841-9cc6b86a5add', calc:'photo-1732437598333-27141529981f', calc2:'photo-1730789701634-5386e7271462',
 won:'photo-1643134756961-e2f24abc2919', contract:'photo-1564846824194-346b7871b855', contract2:'photo-1450101499163-c8848c66ca85',
 subway:'photo-1737969925456-ef52fbec2c55', calendar:'photo-1642618598178-52eb00dc544d', calendar2:'photo-1642943392730-ae57c9b77522',
 think:'photo-1675134165785-921746eab8b9', alley:'photo-1535189043414-47a3c49a0bed', villa_alley:'photo-1670735403682-0faa5ec7dd75', hill_town:'photo-1684221332229-9d17153eb976', phone:'photo-1585060282215-39a72f82385c'};
window.DEF={cover:'apt_cranes',why:'dusk',spec:'apt_tall',rules:'contract',prices:'calc',money:'won',comps:'apt_blue',verdict:'think',schedule:'calendar2',map:'subway'};
window.PH=Object.assign({},DEF,window.POST.photos||{});
window.src=(k,w=1400,h=900)=>/^(https?:|file:|[\w-]+\.(jpe?g|png|webp)$)/.test(PH[k])?PH[k]:`https://images.unsplash.com/${LIB[PH[k]]}?w=${w}&h=${h}&fit=crop&q=80&auto=format`;
