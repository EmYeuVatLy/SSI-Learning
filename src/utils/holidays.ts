// Calendar reference only. Attendance follows approved schedules and published closures.
// https://xaydungchinhsach.chinhphu.vn/lich-nghi-tet-nghi-le-2027-119261115134738791.htm
export function officialHolidays(year:number) {
  const dates:[string,string,string?][]=[
    ['01-01','Tết dương lịch'],['04-30','Ngày Chiến thắng'],['05-01','Quốc tế Lao động'],
    ...(year===2026 ? [['02-16','Tết Nguyên đán','02-20'],['04-26','Giỗ Tổ Hùng Vương'],['09-01','Quốc khánh','09-02']] as [string,string,string?][] :
        year===2027 ? [['02-04','Tết Nguyên đán','02-08'],['04-16','Giỗ Tổ Hùng Vương'],['09-02','Quốc khánh','09-03']] as [string,string,string?][] :
        [['09-02','Quốc khánh']] as [string,string][]),
  ];
  if(year>=2026) dates.push(['11-24','Ngày Văn hóa Việt Nam']);
  if(year>=2027) dates.push(['07-27','Ngày Tổ quốc tri ân · Thương binh, liệt sĩ']);
  return dates.map(([start,title,end])=>({
    id:'official-'+year+'-'+start,title,startsOn:year+'-'+start,endsOn:year+'-'+(end||start),
    note:'Lịch lễ tham khảo. Lịch nghỉ của đơn vị và ngày nghỉ bù theo thông báo của quản trị viên.'
  }));
}
export function upcomingHolidays(today:string){
  const year=Number(today.slice(0,4));
  return [...officialHolidays(year),...officialHolidays(year+1)].filter(h=>{
    const days=(Date.parse(h.startsOn)-Date.parse(today))/86400000;
    return days===1||days===2;
  });
}
