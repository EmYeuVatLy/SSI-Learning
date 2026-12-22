import { useState } from 'react';
import { CourseDetail, type CourseDetailProps } from '../learner/CourseDetail';
import { AdminCourses, type CourseManagementRequest } from './AdminCourses';

/** Administrator shell. Reuses the existing course domain and forms, but exposes staff-only actions. */
export function AdminCourseDetail(props: CourseDetailProps) {
  const [request, setRequest] = useState<CourseManagementRequest | null>(null);
  return <>
    <CourseDetail {...props} onManage={(action, itemId) => setRequest({ courseId: props.course.id, action, itemId })}/>
    <AdminCourses state={props.state} actor={props.actor} onRunMutation={props.onRunMutation} onOpenCourse={() => {}} dialogOnly managementRequest={request?.courseId===props.course.id?request:null}/>
  </>;
}
